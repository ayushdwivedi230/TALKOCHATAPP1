import type { RtcConfigDTO, RtcIceServerDTO } from "@shared/types";
import { getEnv } from "../config/env";

export class RtcService {
  getConfig(): RtcConfigDTO {
    const env = getEnv();
    const iceServers: RtcIceServerDTO[] = [];

    if (env.STUN_SERVER_LIST.length > 0) {
      iceServers.push({ urls: env.STUN_SERVER_LIST });
    }

    const turnConfigured = Boolean(env.TURN_URL && env.TURN_USERNAME && env.TURN_CREDENTIAL);
    if (turnConfigured) {
      iceServers.push({
        urls: env.TURN_URL,
        username: env.TURN_USERNAME,
        credential: env.TURN_CREDENTIAL,
      });
    }

    return {
      iceServers,
      turnConfigured,
    };
  }
}

export const rtcService = new RtcService();
