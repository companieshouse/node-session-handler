import { Request, Response } from "express";
import { CookieConfig } from "../config/CookieConfig";
import { Cookie, validateCookieSignature } from "./model/Cookie";
import { SessionStore } from "./store/SessionStore";
import { DeletionError } from "./store/SessionStoreErrors";
import { SessionKey } from "./keys/SessionKey";

export async function destroySession(request: Request, response: Response, sessionStore: SessionStore, config: CookieConfig): Promise<void> {
    try {
        const cookie = readValidCookie(request, config);
        if (!cookie) {
            return;
        }
        const zxsError = await deleteZxsKey(request, sessionStore);
        await sessionStore.delete(cookie);
        if (zxsError) {
            throw zxsError;
        }
    } finally {
        response.clearCookie(config.cookieName, { domain: config.cookieDomain, path: "/" });
        delete request.session;
    }
}

async function deleteZxsKey(request: Request, sessionStore: SessionStore): Promise<DeletionError | undefined> {
    const zxsKey = request.session?.get<string>(SessionKey.ZXSKey);
    if (!zxsKey) {
        return undefined;
    }
    try {
        await sessionStore.redis.del(zxsKey);
        return undefined;
    } catch (err) {
        return new DeletionError(zxsKey, err as Error);
    }
}

function readValidCookie(request: Request, config: CookieConfig): Cookie | undefined {
    const cookieValue: string | undefined = request.cookies?.[config.cookieName];
    if (!cookieValue) {
        return undefined;
    }
    try {
        validateCookieSignature(cookieValue, config.cookieSecret);
        return Cookie.createFrom(cookieValue);
    } catch {
        return undefined;
    }
}
