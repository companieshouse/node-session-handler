import { Arg, Substitute } from "@fluffy-spoon/substitute";
import { Request, Response } from "express";
import { Redis } from "ioredis";
import { CookieConfig, Session, SessionStore } from "../../src";
import { destroySession } from "../../src/session/DestroySession";
import { SessionKey } from "../../src/session/keys/SessionKey";
import { Cookie } from "../../src/session/model/Cookie";
import { DeletionError } from "../../src/session/store/SessionStoreErrors";

describe("destroySession", () => {
    const config: CookieConfig = {
        cookieName: "__SID",
        cookieDomain: "chs.local",
        cookieSecret: "ChGovUk-XQrbf3sLj2abFxIY2TlapsJ"
    };
    const cookie = Cookie.createNew(config.cookieSecret);

    const buildRequest = (zxsKey?: string): Request => ({
        cookies: { [config.cookieName]: cookie.value },
        session: new Session({ [SessionKey.Id]: cookie.sessionId, [SessionKey.ZXSKey]: zxsKey })
    } as unknown as Request);

    const buildResponse = (): Response => ({
        clearCookie: jest.fn()
    } as unknown as Response);

    it("should delete the session from the session store", async () => {
        const sessionStore = Substitute.for<SessionStore>();
        sessionStore.delete(Arg.any()).returns(Promise.resolve());

        await destroySession(buildRequest(), buildResponse(), sessionStore, config);

        sessionStore.received().delete(Arg.is((c: Cookie) => c.sessionId === cookie.sessionId));
    });

    it("should clear the session cookie using the same domain and path it was set with", async () => {
        const sessionStore = Substitute.for<SessionStore>();
        sessionStore.delete(Arg.any()).returns(Promise.resolve());
        const response = buildResponse();

        await destroySession(buildRequest(), response, sessionStore, config);

        expect(response.clearCookie).toHaveBeenCalledWith("__SID", { domain: "chs.local", path: "/" });
    });

    it("should remove the session from the request so the middleware cannot save it again", async () => {
        const sessionStore = Substitute.for<SessionStore>();
        sessionStore.delete(Arg.any()).returns(Promise.resolve());
        const request = buildRequest();

        await destroySession(request, buildResponse(), sessionStore, config);

        expect(request.session).toBeUndefined();
    });

    describe("ZXS key", () => {
        const buildRedis = () => ({ del: jest.fn().mockResolvedValue(1) });

        it("should delete the ZXS key before deleting the session when the session has one", async () => {
            const redis = buildRedis();
            const sessionStore = new SessionStore(redis as unknown as Redis);

            await destroySession(buildRequest("zxs-key-hash"), buildResponse(), sessionStore, config);

            expect(redis.del).toHaveBeenNthCalledWith(1, "zxs-key-hash");
            expect(redis.del).toHaveBeenNthCalledWith(2, cookie.sessionId);
        });

        it("should only delete the session when the session has no ZXS key", async () => {
            const redis = buildRedis();
            const sessionStore = new SessionStore(redis as unknown as Redis);

            await destroySession(buildRequest(), buildResponse(), sessionStore, config);

            expect(redis.del).toHaveBeenCalledTimes(1);
            expect(redis.del).toHaveBeenCalledWith(cookie.sessionId);
        });
    });

    describe("when Redis fails", () => {
        it("should reject but still clear the cookie and remove the session from the request when the session cannot be deleted", async () => {
            const redis = { del: jest.fn().mockRejectedValue(new Error("Redis down")) };
            const sessionStore = new SessionStore(redis as unknown as Redis);
            const request = buildRequest();
            const response = buildResponse();

            await expect(destroySession(request, response, sessionStore, config)).rejects.toBeInstanceOf(DeletionError);

            expect(response.clearCookie).toHaveBeenCalledWith("__SID", { domain: "chs.local", path: "/" });
            expect(request.session).toBeUndefined();
        });

        it("should still delete the session but reject when the ZXS key cannot be deleted", async () => {
            const redis = { del: jest.fn().mockRejectedValueOnce(new Error("Redis down")).mockResolvedValueOnce(1) };
            const sessionStore = new SessionStore(redis as unknown as Redis);

            await expect(destroySession(buildRequest("zxs-key-hash"), buildResponse(), sessionStore, config))
                .rejects.toBeInstanceOf(DeletionError);

            expect(redis.del).toHaveBeenCalledWith(cookie.sessionId);
        });
    });

    describe("when there is no valid session cookie", () => {
        it("should clear the cookie without touching Redis when there is no session cookie", async () => {
            const redis = { del: jest.fn() };
            const request = { cookies: {} } as unknown as Request;
            const response = buildResponse();

            await destroySession(request, response, new SessionStore(redis as unknown as Redis), config);

            expect(redis.del).not.toHaveBeenCalled();
            expect(response.clearCookie).toHaveBeenCalledWith("__SID", { domain: "chs.local", path: "/" });
        });

        it("should not delete anything from Redis when the session cookie signature is invalid", async () => {
            const redis = { del: jest.fn() };
            const forgedCookie = Cookie.createNew("a-different-secret-that-is-long-enough");
            const request = { cookies: { [config.cookieName]: forgedCookie.value } } as unknown as Request;

            await destroySession(request, buildResponse(), new SessionStore(redis as unknown as Redis), config);

            expect(redis.del).not.toHaveBeenCalled();
        });
    });
});
