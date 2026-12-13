import { Router } from "express";
import { friendsController } from "../controllers/friends.controller";
import { requireAuth } from "../middleware/auth.middleware";
import { createLookupRateLimiter } from "../middleware/rate-limit.middleware";
import { validateBody, validateParams, validateQuery } from "../middleware/validate.middleware";
import { asyncHandler } from "../utils/async-handler";
import {
  exactUsernameLookupQuerySchema,
  friendIdParamSchema,
  friendRequestIdParamSchema,
  sendFriendRequestBodySchema,
} from "../validators/friends.validator";

export function createFriendsRouter(): Router {
  const router = Router();
  const lookupRateLimiter = createLookupRateLimiter();

  router.use(requireAuth);

  router.get(
    "/search",
    lookupRateLimiter,
    validateQuery(exactUsernameLookupQuerySchema),
    asyncHandler(friendsController.lookupExact),
  );
  router.get("/", asyncHandler(friendsController.listFriends));
  router.get("/requests/incoming", asyncHandler(friendsController.listIncoming));
  router.get("/requests/outgoing", asyncHandler(friendsController.listOutgoing));
  router.post(
    "/requests",
    lookupRateLimiter,
    validateBody(sendFriendRequestBodySchema),
    asyncHandler(friendsController.sendRequest),
  );
  router.post(
    "/requests/:requestId/accept",
    validateParams(friendRequestIdParamSchema),
    asyncHandler(friendsController.acceptRequest),
  );
  router.post(
    "/requests/:requestId/decline",
    validateParams(friendRequestIdParamSchema),
    asyncHandler(friendsController.declineRequest),
  );
  router.delete(
    "/requests/:requestId",
    validateParams(friendRequestIdParamSchema),
    asyncHandler(friendsController.cancelRequest),
  );
  router.delete(
    "/:friendId",
    validateParams(friendIdParamSchema),
    asyncHandler(friendsController.removeFriend),
  );

  return router;
}
