import { Arg, Substitute } from "@fluffy-spoon/substitute";
import { Request, Response } from "express";
import { CookieConfig, Session, SessionStore } from "../../src";
import { destroySession } from "../../src/session/DestroySession";
import { SessionKey } from "../../src/session/keys/SessionKey";
import { Cookie } from "../../src/session/model/Cookie";

describe("destroySession", () => {
    const config: CookieConfig = {
        cookieName: "__SID",
        cookieDomain: "chs.local",
        cookieSecret: "ChGovUk-XQrbf3sLj2abFxIY2TlapsJ"
    };
    const cookie = Cookie.createNew(config.cookieSecret);

    const buildRequest = (): Request => ({
        cookies: { [config.cookieName]: cookie.value },
        session: new Session({ [SessionKey.Id]: cookie.sessionId })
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
});
