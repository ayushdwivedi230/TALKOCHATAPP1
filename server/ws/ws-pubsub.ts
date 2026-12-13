import Redis from "ioredis";
import crypto from "crypto";
import type { OnlineUserDTO, ServerWsEvent } from "@shared/types";
import { getEnv } from "../config/env";
import { logger } from "../config/logger";
import type { WsPresenceRegistry } from "./ws-presence";

export interface RealtimeAdapter {
  readonly mode: "memory" | "redis";
  publishToUsers(userIds: number[], event: ServerWsEvent): Promise<void>;
  publishBroadcast(event: ServerWsEvent): Promise<void>;
  registerPresence(userId: number, username: string, connectionId: string, showOnline: boolean): Promise<void>;
  unregisterPresence(userId: number, connectionId: string): Promise<void>;
  getVisibleOnlineUsers(): Promise<OnlineUserDTO[]>;
  isUserVisiblyOnline(userId: number): Promise<boolean>;
  close(): Promise<void>;
}

const WS_CHANNEL = "talko:ws:events";
const PRESENCE_ONLINE_HASH = "talko:presence:visible";
const PRESENCE_CONN_KEY = (userId: number) => `talko:presence:conns:${userId}`;

export class InMemoryRealtimeAdapter implements RealtimeAdapter {
  public readonly mode = "memory" as const;

  constructor(private readonly localRegistry: WsPresenceRegistry) {}

  async publishToUsers(userIds: number[], event: ServerWsEvent): Promise<void> {
    this.localRegistry.emitToUsers(userIds, event);
  }

  async publishBroadcast(event: ServerWsEvent): Promise<void> {
    this.localRegistry.broadcastAll(event);
  }

  async registerPresence(): Promise<void> {
    // Tracked in localRegistry directly by ws-server
  }

  async unregisterPresence(): Promise<void> {
    // Tracked in localRegistry directly by ws-server
  }

  async getVisibleOnlineUsers(): Promise<OnlineUserDTO[]> {
    return this.localRegistry.getOnlineUsers();
  }

  async isUserVisiblyOnline(userId: number): Promise<boolean> {
    return this.localRegistry.isUserVisiblyOnline(userId);
  }

  async close(): Promise<void> {}
}

interface RedisPubSubPayload {
  instanceId: string;
  broadcast?: boolean;
  userIds?: number[];
  event: ServerWsEvent;
}

export class RedisRealtimeAdapter implements RealtimeAdapter {
  public readonly mode = "redis" as const;
  private readonly instanceId = crypto.randomUUID();
  private readonly pub: Redis;
  private readonly sub: Redis;

  constructor(
    redisUrl: string,
    private readonly localRegistry: WsPresenceRegistry,
  ) {
    this.pub = new Redis(redisUrl, { maxRetriesPerRequest: 3, lazyConnect: true });
    this.sub = new Redis(redisUrl, { maxRetriesPerRequest: 3, lazyConnect: true });

    this.pub.on("error", (err) => {
      logger.error("redis.pub_error", { error: err });
    });
    this.sub.on("error", (err) => {
      logger.error("redis.sub_error", { error: err });
    });
  }

  async init(): Promise<void> {
    await Promise.all([this.pub.connect(), this.sub.connect()]);
    await this.sub.subscribe(WS_CHANNEL);
    this.sub.on("message", (channel, raw) => {
      if (channel !== WS_CHANNEL) return;
      try {
        const msg = JSON.parse(raw) as RedisPubSubPayload;
        if (msg.instanceId === this.instanceId) return;
        if (msg.broadcast) {
          this.localRegistry.broadcastAll(msg.event);
        } else if (msg.userIds && msg.userIds.length > 0) {
          this.localRegistry.emitToUsers(msg.userIds, msg.event);
        }
      } catch (err) {
        logger.error("redis.pubsub_parse_error", { error: err });
      }
    });
    logger.info("redis.realtime_initialized", { instanceId: this.instanceId });
  }

  async publishToUsers(userIds: number[], event: ServerWsEvent): Promise<void> {
    this.localRegistry.emitToUsers(userIds, event);
    const payload: RedisPubSubPayload = {
      instanceId: this.instanceId,
      userIds,
      event,
    };
    await this.pub.publish(WS_CHANNEL, JSON.stringify(payload));
  }

  async publishBroadcast(event: ServerWsEvent): Promise<void> {
    this.localRegistry.broadcastAll(event);
    const payload: RedisPubSubPayload = {
      instanceId: this.instanceId,
      broadcast: true,
      event,
    };
    await this.pub.publish(WS_CHANNEL, JSON.stringify(payload));
  }

  async registerPresence(
    userId: number,
    username: string,
    connectionId: string,
    showOnline: boolean,
  ): Promise<void> {
    const connKey = PRESENCE_CONN_KEY(userId);
    await this.pub.sadd(connKey, `${this.instanceId}:${connectionId}`);
    await this.pub.expire(connKey, 3600);
    if (showOnline) {
      await this.pub.hset(PRESENCE_ONLINE_HASH, String(userId), username);
    } else {
      await this.pub.hdel(PRESENCE_ONLINE_HASH, String(userId));
    }
  }

  async unregisterPresence(userId: number, connectionId: string): Promise<void> {
    const connKey = PRESENCE_CONN_KEY(userId);
    await this.pub.srem(connKey, `${this.instanceId}:${connectionId}`);
    const remaining = await this.pub.scard(connKey);
    if (remaining === 0) {
      await this.pub.hdel(PRESENCE_ONLINE_HASH, String(userId));
    }
  }

  async getVisibleOnlineUsers(): Promise<OnlineUserDTO[]> {
    const entries = await this.pub.hgetall(PRESENCE_ONLINE_HASH);
    return Object.entries(entries).map(([id, username]) => ({
      id: Number(id),
      username,
    }));
  }

  async isUserVisiblyOnline(userId: number): Promise<boolean> {
    const val = await this.pub.hexists(PRESENCE_ONLINE_HASH, String(userId));
    return val === 1;
  }

  async close(): Promise<void> {
    await Promise.allSettled([this.sub.quit(), this.pub.quit()]);
    logger.info("redis.realtime_closed");
  }
}

export async function createRealtimeAdapter(
  localRegistry: WsPresenceRegistry,
): Promise<RealtimeAdapter> {
  const env = getEnv();
  if (!env.REDIS_URL) {
    logger.info("realtime.single_instance_mode");
    return new InMemoryRealtimeAdapter(localRegistry);
  }

  const adapter = new RedisRealtimeAdapter(env.REDIS_URL, localRegistry);
  try {
    await adapter.init();
    return adapter;
  } catch (err) {
    logger.warn("realtime.redis_fallback_memory", { error: err });
    await adapter.close();
    return new InMemoryRealtimeAdapter(localRegistry);
  }
}
