import express, { NextFunction } from "express";
import { Request, Response } from "express";
import config from "./config.js";
import { createUser, deleteAllUsers, getUserByEmail, updateUser, upgradeUserToChirpyRed } from "./db/queries/users.js";
import { createChirp , getAllChirps, getChirpById, deleteChirp} from "./db/queries/chirps.js";
import { createRefreshToken, getUserFromRefreshToken, revokeRefreshToken } from "./db/queries/refreshTokens.js";
import { hashPassword, checkPasswordHash, makeJWT, validateJWT, getBearerToken, makeRefreshToken, getAPIKey } from "./auth.js";

const app = express();
const PORT = 8080;
app.use(middlewareLogResponses);
app.use(express.json());
app.use("/app",middlewareMetricsInc, express.static("./src/app"));
app.get("/api/healthz", handlerReadiness);
app.get("/admin/metrics", handlerMetricsLog);
app.post("/admin/reset", handlerReset);
app.post("/api/chirps", handlerCreateChirp);
app.get("/api/chirps", handlerGetChirps);
app.get("/api/chirps/:chirpId",handlerGetChirp);
app.delete("/api/chirps/:chirpId",handlerDeleteChirp);
app.post("/api/users",handlerCreateUser);
app.put("/api/users",handlerUpdateUser);
app.post("/api/login",handlerLogin);
app.post("/api/refresh",handlerRefresh);
app.post("/api/revoke",handlerRevoke);
app.post("/api/polka/webhooks",handlerPolkaWebhook);
app.use(middlewareErrorHandler);
app.listen(PORT, () => {
  console.log(`Server is running at http://localhost:${PORT}`);
});
app.use((err: Error, req: Request, res: Response, next: NextFunction) => {
  res.status(400).send({ error: "Something went wrong" });
});

const profaneWords = ["kerfuffle", "sharbert", "fornax"];

type UserResponse = Omit<
  Awaited<ReturnType<typeof createUser>>,
  "hashedPassword"
>;
type ChirpResponse = {
  id: string;
  createdAt: Date;
  updatedAt: Date;
  body: string;
  userId: string;
};


async function handlerCreateUser(req: Request, res: Response, next: NextFunction) {
   const params = req.body;

  if (typeof params.email !== "string") {
    throw new BadRequestError("Email is required");
  }
  if (typeof params.password !== "string") {
    throw new BadRequestError("Password is required");
  }

  const hashedPassword = await hashPassword(params.password);

  const user = await createUser({ email: params.email, hashedPassword });
    if (!user) {
    throw new Error("Could not create user");
  }

  const { hashedPassword: _, ...userResponse }: { hashedPassword: string } & UserResponse = user;

  res.status(201).json(userResponse);

}

async function handlerUpdateUser(req: Request, res: Response) {
  const token = getBearerToken(req);
  const userId = validateJWT(token, config.api.jwtSecret);

  const params = req.body;

  if (typeof params.email !== "string") {
    throw new BadRequestError("Email is required");
  }
  if (typeof params.password !== "string") {
    throw new BadRequestError("Password is required");
  }

  const hashedPassword = await hashPassword(params.password);

  const user = await updateUser(userId, params.email, hashedPassword);
  if (!user) {
    throw new Error("Could not update user");
  }

  const { hashedPassword: _, ...userResponse }: { hashedPassword: string } & UserResponse = user;

  res.status(200).json(userResponse);
}

const ACCESS_TOKEN_EXPIRES_IN_SECONDS = 60 * 60;
const REFRESH_TOKEN_EXPIRES_IN_MS = 60 * 24 * 60 * 60 * 1000;

async function handlerLogin(req: Request, res: Response) {
  const params = req.body;

  try {
    const user = await getUserByEmail(params.email);
    const passwordMatches = await checkPasswordHash(
      params.password,
      user.hashedPassword,
    );
    if (!passwordMatches) {
      throw new Error("Password mismatch");
    }

    const token = makeJWT(
      user.id,
      ACCESS_TOKEN_EXPIRES_IN_SECONDS,
      config.api.jwtSecret,
    );

    const refreshToken = await createRefreshToken({
      token: makeRefreshToken(),
      userId: user.id,
      expiresAt: new Date(Date.now() + REFRESH_TOKEN_EXPIRES_IN_MS),
    });

    const { hashedPassword: _, ...userResponse }: { hashedPassword: string } & UserResponse = user;
    res.status(200).json({ ...userResponse, token, refreshToken: refreshToken.token });
  } catch {
    throw new UnauthorizedError("Incorrect email or password");
  }
}

async function handlerRefresh(req: Request, res: Response) {
  const refreshToken = getBearerToken(req);

  const user = await getUserFromRefreshToken(refreshToken);
  if (!user) {
    throw new UnauthorizedError("Invalid refresh token");
  }

  const token = makeJWT(
    user.id,
    ACCESS_TOKEN_EXPIRES_IN_SECONDS,
    config.api.jwtSecret,
  );

  res.status(200).json({ token });
}

async function handlerRevoke(req: Request, res: Response) {
  const refreshToken = getBearerToken(req);

  await revokeRefreshToken(refreshToken);

  res.status(204).send();
}
async function handlerPolkaWebhook(req: Request, res: Response) {
  const apiKey = getAPIKey(req);
  if (apiKey !== config.api.polkaKey) {
    throw new UnauthorizedError("Invalid API key");
  }

  const params = req.body;

  if (params.event !== "user.upgraded") {
    res.status(204).send();
    return;
  }

  const userId = params.data?.userId;
  if (typeof userId !== "string") {
    throw new BadRequestError("Missing userId");
  }

  const user = await upgradeUserToChirpyRed(userId);
  if (!user) {
    throw new NotFoundError(`User with id ${userId} not found`);
  }

  res.status(204).send();
}

async function handlerCreateChirp(req: Request, res: Response) {
  type ChirpRequest = {
    body: string;
  };

  const token = getBearerToken(req);
  const userId = validateJWT(token, config.api.jwtSecret);

  const params: ChirpRequest = req.body;

  if (typeof params.body !== "string") {
    throw new BadRequestError("Something went wrong");
  }

  if (params.body.length > 140) {
    throw new BadRequestError("Chirp is too long. Max length is 140");
  }

  const cleanedBody = cleanBody(params.body, profaneWords);

  const chirp = await createChirp({
    body: cleanedBody,
    userId,
  });

  if (!chirp) {
    throw new Error("Could not create chirp");
  }

  const chirpResponse: ChirpResponse = {
    id: chirp.id,
    createdAt: chirp.createdAt,
    updatedAt: chirp.updatedAt,
    body: chirp.body,
    userId: chirp.userId,
  };

  res.status(201).json(chirpResponse);
}

async function handlerGetChirp(req: Request, res: Response) {
  const chirpId = req.params.chirpId as string;
  
  const chirp = await getChirpById(chirpId);

  if (!chirp) {
    throw new NotFoundError(`Chirp with id ${chirpId} not found`);
  }

  const chirpResponse: ChirpResponse = {
    id: chirp.id,
    createdAt: chirp.createdAt,
    updatedAt: chirp.updatedAt,
    body: chirp.body,
    userId: chirp.userId,
  };

  res.status(200).json(chirpResponse);
}

async function handlerDeleteChirp(req: Request, res: Response) {
  const token = getBearerToken(req);
  const userId = validateJWT(token, config.api.jwtSecret);

  const chirpId = req.params.chirpId as string;

  const chirp = await getChirpById(chirpId);
  if (!chirp) {
    throw new NotFoundError(`Chirp with id ${chirpId} not found`);
  }

  if (chirp.userId !== userId) {
    throw new ForbiddenError("You are not the author of this chirp");
  }

  await deleteChirp(chirpId);

  res.status(204).send();
}

async function handlerGetChirps(req: Request, res: Response) {
  const authorId = req.query.authorId;
  const chirps = await getAllChirps(
    typeof authorId === "string" ? authorId : undefined,
  );

  const chirpResponses: ChirpResponse[] = chirps.map((chirp) => ({
    id: chirp.id,
    createdAt: chirp.createdAt,
    updatedAt: chirp.updatedAt,
    body: chirp.body,
    userId: chirp.userId,
  }));

  const sort = req.query.sort === "desc" ? "desc" : "asc";
  chirpResponses.sort((a, b) =>
    sort === "asc"
      ? a.createdAt.getTime() - b.createdAt.getTime()
      : b.createdAt.getTime() - a.createdAt.getTime(),
  );

  res.status(200).json(chirpResponses);
}

function cleanBody(body: string, profaneWords: string[]): string {
  const words = body.split(" ");

  const cleanedWords = words.map((word) => {
    if (profaneWords.includes(word.toLowerCase())) {
      return "****";
    }
    return word;
  });

  return cleanedWords.join(" ");
}
function handlerReadiness(req: Request, res: Response) {
    res.set("Content-Type", "text/plain; charset=utf-8");
    res.status(200).send("OK");
}

async function handlerReset(req: Request, res: Response) {
  if (config.api.platform !== "dev") {
    throw new ForbiddenError("Reset is only allowed in dev environment");
  }

  await deleteAllUsers();

  res.status(200).send("Database reset to initial state");
}
function middlewareLogResponses(req: Request, res: Response, next: NextFunction) {
    res.on("finish", () => {if (res.statusCode >= 400) {
        console.log(`[NON-OK] ${req.method} ${req.url} - Status: ${res.statusCode}`);
    } })
    next();
  }

function middlewareMetricsInc(req: Request, res: Response, next: NextFunction) {
    config.api.fileserverHits++;
    next();
}

function handlerMetricsLog(req: Request, res: Response) {
    res.set("Content-Type", "text/html; charset=utf-8");
    const html = `<html>
  <body>
    <h1>Welcome, Chirpy Admin</h1>
    <p>Chirpy has been visited ${config.api.fileserverHits} times!</p>
  </body>
</html>
`;
    res.status(200).send(html);
}
export class BadRequestError extends Error {
  constructor(message: string) {
    super(message);
  }
}

export class UnauthorizedError extends Error {
  constructor(message: string) {
    super(message);
  }
}

export class ForbiddenError extends Error {
  constructor(message: string) {
    super(message);
  }
}

export class NotFoundError extends Error {
  constructor(message: string) {
    super(message);
  }
}
function middlewareErrorHandler(
  err: Error,
  req: Request,
  res: Response,
  next: NextFunction,
) {
  if (err instanceof BadRequestError) {
    res.status(400).json({ error: err.message });
  } else if (err instanceof UnauthorizedError) {
    res.status(401).json({ error: err.message });
  } else if (err instanceof ForbiddenError) {
    res.status(403).json({ error: err.message });
  } else if (err instanceof NotFoundError) {
    res.status(404).json({ error: err.message });
  } else {
    console.log(err.message);
    res.status(500).json({ error: "Something went wrong on our end" });
  }
}