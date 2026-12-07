import { TRPCError, initTRPC } from "@trpc/server";
import type { Request, Response } from "express";
import superjson from "superjson";
import { UNAUTHED_ERR_MSG } from "@shared/const";
import type { LocalPrincipal } from "./users";

export type LocalTrpcContext = {
  req: Request;
  res: Response;
  user: LocalPrincipal | undefined;
  sessionValid: boolean;
  sameOrigin: (req: Request) => boolean;
};

export const localRpc = initTRPC.context<LocalTrpcContext>().create({ transformer: superjson });
export const localAuthenticated = localRpc.procedure.use(({ ctx, next }) => {
  if (!ctx.sessionValid || !ctx.user) throw new TRPCError({ code: "UNAUTHORIZED", message: UNAUTHED_ERR_MSG });
  return next({ ctx: { user: ctx.user } });
});
