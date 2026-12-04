import { Request, Response } from "express";
import { CookieConfig } from "../config/CookieConfig";
import { Cookie } from "./model/Cookie";
import { SessionStore } from "./store/SessionStore";

export async function destroySession(request: Request, response: Response, sessionStore: SessionStore, config: CookieConfig): Promise<void> {
    const cookie = Cookie.createFrom(request.cookies[config.cookieName]);
    await sessionStore.delete(cookie);
    response.clearCookie(config.cookieName, { domain: config.cookieDomain, path: "/" });
}
