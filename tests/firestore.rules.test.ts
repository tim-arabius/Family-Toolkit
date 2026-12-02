/**
 * Verifies firestore.rules against the local emulator. Run: npm run test:rules
 * The allowlist placeholder is swapped for a test address, so these tests
 * check the rule *logic* regardless of which email you configure.
 */
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, beforeEach, describe, it } from "vitest";
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from "@firebase/rules-unit-testing";
import { collection, deleteDoc, doc, getDoc, getDocs, query, setDoc, where } from "firebase/firestore";

const OWNER = { uid: "owner-uid", email: "owner@test.dev" };
const PARTNER = { uid: "partner-uid", email: "partner@test.dev" };
const STRANGER = { uid: "stranger-uid", email: "stranger@test.dev" };

let env: RulesTestEnvironment;

beforeAll(async () => {
  const rules = readFileSync(new URL("../firestore.rules", import.meta.url), "utf8");
  env = await initializeTestEnvironment({ projectId: "demo-toolbox", firestore: { rules } });
});
// Who's allowed lives in the database: the owner is an admin, the partner a member.
beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (c) => {
    await setDoc(doc(c.firestore(), `access/${OWNER.email}`), { role: "admin" });
    await setDoc(doc(c.firestore(), `access/${PARTNER.email}`), { role: "member" });
  });
});
afterAll(() => env.cleanup());

const asUser = (uid: string, email: string, verified = true) =>
  env.authenticatedContext(uid, { email, email_verified: verified }).firestore();

describe("firestore.rules", () => {
  it("lets the allowlisted owner read/write their own data", async () => {
    const db = asUser(OWNER.uid, OWNER.email);
    await assertSucceeds(setDoc(doc(db, `users/${OWNER.uid}`), { a: 1 }));
    await assertSucceeds(setDoc(doc(db, `users/${OWNER.uid}/tools/notes/items/n1`), { text: "hi" }));
    await assertSucceeds(getDoc(doc(db, `users/${OWNER.uid}/tools/notes/items/n1`)));
  });

  it("blocks unauthenticated access", async () => {
    const db = env.unauthenticatedContext().firestore();
    await assertFails(getDoc(doc(db, `users/${OWNER.uid}`)));
    await assertFails(setDoc(doc(db, `users/${OWNER.uid}`), { a: 1 }));
  });

  it("blocks a signed-in Google account that is not on the allowlist", async () => {
    const db = asUser("stranger", "stranger@gmail.com");
    await assertFails(setDoc(doc(db, "users/stranger"), { a: 1 }));
    await assertFails(getDoc(doc(db, `users/${OWNER.uid}`)));
  });

  it("blocks the owner's email when it is not verified", async () => {
    const db = asUser(OWNER.uid, OWNER.email, false);
    await assertFails(setDoc(doc(db, `users/${OWNER.uid}`), { a: 1 }));
  });

  it("blocks an allowlisted account from another uid's subtree", async () => {
    const db = asUser(OWNER.uid, OWNER.email);
    await assertFails(setDoc(doc(db, "users/someone-else/tools/notes/items/x"), { a: 1 }));
  });

  it("gives two approved people separate, private data", async () => {
    const mine = asUser(OWNER.uid, OWNER.email);
    const theirs = asUser(PARTNER.uid, PARTNER.email);
    await assertSucceeds(setDoc(doc(mine, `users/${OWNER.uid}/tools/lifting/entries/a`), { w: 100 }));
    await assertSucceeds(setDoc(doc(theirs, `users/${PARTNER.uid}/tools/lifting/entries/b`), { w: 60 }));
    // Neither can read or write the other's data, at any depth.
    await assertFails(getDoc(doc(theirs, `users/${OWNER.uid}/tools/lifting/entries/a`)));
    await assertFails(getDoc(doc(theirs, `users/${OWNER.uid}`)));
    await assertFails(setDoc(doc(theirs, `users/${OWNER.uid}/tools/lifting/entries/x`), { w: 1 }));
    await assertFails(getDoc(doc(mine, `users/${PARTNER.uid}/tools/lifting/entries/b`)));
  });

  describe("shopping lists", () => {
    const list = (members: string[], createdBy = OWNER.uid) => ({ name: "Weekly shop", createdBy, createdAt: 1, memberUids: members, members: {} });

    it("lets members share a list, its items, staples and history", async () => {
      const mine = asUser(OWNER.uid, OWNER.email);
      const theirs = asUser(PARTNER.uid, PARTNER.email);
      await assertSucceeds(setDoc(doc(mine, "lists/l1"), list([OWNER.uid, PARTNER.uid])));
      await assertSucceeds(setDoc(doc(theirs, "lists/l1/items/i1"), { name: "Milk", status: "need" }));
      await assertSucceeds(setDoc(doc(mine, "lists/l1/items/i1"), { status: "cart" }, { merge: true }));
      await assertSucceeds(setDoc(doc(theirs, "lists/l1/staples/milk"), { name: "Milk" }));
      await assertSucceeds(setDoc(doc(mine, "lists/l1/history/milk"), { name: "Milk", count: 1 }));
      await assertSucceeds(getDocs(query(collection(theirs, "lists"), where("memberUids", "array-contains", PARTNER.uid))));
      await assertSucceeds(setDoc(doc(theirs, "lists/l1"), { name: "Big shop" }, { merge: true }));
    });

    it("keeps a private list private, and only the creator can delete it", async () => {
      const mine = asUser(OWNER.uid, OWNER.email);
      const theirs = asUser(PARTNER.uid, PARTNER.email);
      await assertSucceeds(setDoc(doc(mine, "lists/l2"), list([OWNER.uid])));
      await assertSucceeds(setDoc(doc(mine, "lists/l2/items/i1"), { name: "Gift" }));
      await assertFails(getDoc(doc(theirs, "lists/l2")));
      await assertFails(getDoc(doc(theirs, "lists/l2/items/i1")));
      await assertFails(setDoc(doc(theirs, "lists/l2/items/x"), { name: "Sneaky" }));
      await assertSucceeds(setDoc(doc(mine, "lists/l3"), list([OWNER.uid, PARTNER.uid])));
      await assertFails(deleteDoc(doc(theirs, "lists/l3")));
      await assertFails(setDoc(doc(theirs, "lists/l3"), { createdBy: PARTNER.uid }, { merge: true }));
      await assertFails(setDoc(doc(asUser(STRANGER.uid, STRANGER.email), "lists/l4"), list([STRANGER.uid], STRANGER.uid)));
    });
  });

  describe("to-dos", () => {
    const list = (members: string[], createdBy = OWNER.uid) => ({ name: "Home", createdBy, createdAt: 1, updatedAt: 1, memberUids: members, members: {} });
    it("shares a list and its to-dos only with members; only the creator deletes it", async () => {
      const mine = asUser(OWNER.uid, OWNER.email);
      const theirs = asUser(PARTNER.uid, PARTNER.email);
      await assertSucceeds(setDoc(doc(mine, "todoLists/home"), list([OWNER.uid, PARTNER.uid])));
      await assertSucceeds(setDoc(doc(theirs, "todoLists/home/todos/t1"), { title: "Bins", createdBy: PARTNER.uid }));
      await assertSucceeds(getDocs(query(collection(theirs, "todoLists"), where("memberUids", "array-contains", PARTNER.uid))));
      await assertFails(deleteDoc(doc(theirs, "todoLists/home")));
      await assertSucceeds(setDoc(doc(mine, "todoLists/personal"), list([OWNER.uid])));
      await assertSucceeds(setDoc(doc(mine, "todoLists/personal/todos/t2"), { title: "Dentist" }));
      await assertFails(getDoc(doc(theirs, "todoLists/personal")));
      await assertFails(getDoc(doc(theirs, "todoLists/personal/todos/t2")));
      await assertFails(setDoc(doc(theirs, "todoLists/personal/todos/x"), { title: "Sneaky" }));
      await assertFails(setDoc(doc(theirs, "todoLists/p2"), list([OWNER.uid], OWNER.uid)));
    });
  });

  describe("meals", () => {
    const week = (members: string[], createdBy = OWNER.uid) => ({ start: "2026-11-30", createdBy, createdAt: 1, updatedAt: 1, memberUids: members, members: {}, slots: {} });

    it("shares the recipe library with everyone approved; only the adder deletes", async () => {
      const mine = asUser(OWNER.uid, OWNER.email);
      const theirs = asUser(PARTNER.uid, PARTNER.email);
      await assertSucceeds(setDoc(doc(mine, "recipes/r1"), { title: "Soup", createdBy: OWNER.uid }));
      await assertSucceeds(getDocs(collection(theirs, "recipes")));
      await assertSucceeds(setDoc(doc(theirs, "recipes/r1"), { title: "Leek soup" }, { merge: true }));
      await assertFails(setDoc(doc(theirs, "recipes/r1"), { createdBy: PARTNER.uid }, { merge: true }));
      await assertFails(setDoc(doc(theirs, "recipes/r2"), { title: "Fake", createdBy: OWNER.uid }));
      await assertFails(deleteDoc(doc(theirs, "recipes/r1")));
      await assertSucceeds(deleteDoc(doc(mine, "recipes/r1")));
      await assertFails(getDocs(collection(asUser(STRANGER.uid, STRANGER.email), "recipes")));
    });

    it("shares a week only with its members", async () => {
      const mine = asUser(OWNER.uid, OWNER.email);
      const theirs = asUser(PARTNER.uid, PARTNER.email);
      await assertSucceeds(setDoc(doc(mine, "weeks/w1"), week([OWNER.uid])));
      await assertFails(getDoc(doc(theirs, "weeks/w1")));
      await assertSucceeds(setDoc(doc(mine, "weeks/w1"), { memberUids: [OWNER.uid, PARTNER.uid] }, { merge: true }));
      await assertSucceeds(getDoc(doc(theirs, "weeks/w1")));
      await assertSucceeds(setDoc(doc(theirs, "weeks/w1"), { slots: { "2026-11-30:dinner": { kind: "out", note: "" } } }, { merge: true }));
      await assertSucceeds(getDocs(query(collection(theirs, "weeks"), where("memberUids", "array-contains", PARTNER.uid))));
      await assertFails(deleteDoc(doc(theirs, "weeks/w1")));
      await assertFails(setDoc(doc(theirs, "weeks/w2"), week([OWNER.uid], PARTNER.uid)));
    });

    it("lets approved people read and set the AI choice", async () => {
      const mine = asUser(OWNER.uid, OWNER.email);
      await assertSucceeds(setDoc(doc(mine, "config/meals"), { provider: "gemini" }));
      await assertSucceeds(getDoc(doc(asUser(PARTNER.uid, PARTNER.email), "config/meals")));
      await assertFails(getDoc(doc(asUser(STRANGER.uid, STRANGER.email), "config/meals")));
    });
  });

  describe("Claude connector", () => {
    it("keeps connections private to their owner and the token store server-only", async () => {
      const mine = asUser(OWNER.uid, OWNER.email);
      const theirs = asUser(PARTNER.uid, PARTNER.email);
      await env.withSecurityRulesDisabled(async (c) => {
        await setDoc(doc(c.firestore(), `users/${OWNER.uid}/mcpGrants/g1`), { clientId: "c", createdAt: 1 });
        await setDoc(doc(c.firestore(), "oauthTokens/abc"), { kind: "access", uid: OWNER.uid });
      });
      await assertSucceeds(getDoc(doc(mine, `users/${OWNER.uid}/mcpGrants/g1`)));
      await assertFails(getDoc(doc(theirs, `users/${OWNER.uid}/mcpGrants/g1`)));
      await assertSucceeds(deleteDoc(doc(mine, `users/${OWNER.uid}/mcpGrants/g1`)));
      for (const path of ["oauthTokens/abc", "oauthClients/c", "oauthCodes/x", "oauthRequests/r", "flightSubs/BA81"]) {
        await assertFails(getDoc(doc(mine, path)));
        await assertFails(setDoc(doc(mine, path), { uid: OWNER.uid }));
      }
    });
  });

  describe("travel", () => {
    const trip = (members: string[], createdBy = OWNER.uid) => ({ title: "Ghana", createdBy, createdAt: 1, memberUids: members, members: {} });

    it("lets trip members read and write the trip and everything in it", async () => {
      const mine = asUser(OWNER.uid, OWNER.email);
      const theirs = asUser(PARTNER.uid, PARTNER.email);
      await assertSucceeds(setDoc(doc(mine, "trips/t1"), trip([OWNER.uid, PARTNER.uid])));
      await assertSucceeds(setDoc(doc(mine, "trips/t1/items/i1"), { kind: "flight" }));
      await assertSucceeds(setDoc(doc(theirs, "trips/t1/docs/d1"), { name: "Visa" }));
      await assertSucceeds(setDoc(doc(theirs, "trips/t1/docs/d1/chunks/c0"), { i: 0 }));
      await assertSucceeds(getDoc(doc(theirs, "trips/t1/items/i1")));
      // Shared to-do list: any member can add and tick off.
      await assertSucceeds(setDoc(doc(mine, "trips/t1/todos/x1"), { text: "Get visa", forUids: [PARTNER.uid] }));
      await assertSucceeds(setDoc(doc(theirs, "trips/t1/todos/x1"), { status: "done" }, { merge: true }));
      // Jet lag settings: a planner can set up a traveller's plan.
      await assertSucceeds(setDoc(doc(mine, `trips/t1/jetlag/${PARTNER.uid}`), { bed: "22:30", wake: "06:30" }));
      // Pushes are queued only by their owner.
      await assertSucceeds(setDoc(doc(theirs, `users/${PARTNER.uid}/pushQueue/p1`), { title: "Sleep", dueAt: 1, sentAt: null }));
      await assertFails(setDoc(doc(mine, `users/${PARTNER.uid}/pushQueue/p2`), { title: "Sleep", dueAt: 1, sentAt: null }));
      await assertSucceeds(getDocs(query(collection(theirs, "trips"), where("memberUids", "array-contains", PARTNER.uid))));
    });

    it("keeps trips away from approved people who aren't members", async () => {
      const mine = asUser(OWNER.uid, OWNER.email);
      const theirs = asUser(PARTNER.uid, PARTNER.email);
      await assertSucceeds(setDoc(doc(mine, "trips/t2"), trip([OWNER.uid])));
      await assertSucceeds(setDoc(doc(mine, "trips/t2/docs/d1"), { name: "Passport" }));
      await assertFails(getDoc(doc(theirs, "trips/t2")));
      await assertFails(getDoc(doc(theirs, "trips/t2/docs/d1")));
      await assertFails(setDoc(doc(theirs, "trips/t2/items/x"), { kind: "flight" }));
      await assertFails(getDocs(collection(theirs, "trips/t2/todos")));
      await assertFails(getDocs(collection(theirs, "trips")));
    });

    it("blocks unapproved accounts even if listed as members", async () => {
      const mine = asUser(OWNER.uid, OWNER.email);
      await assertSucceeds(setDoc(doc(mine, "trips/t3"), trip([OWNER.uid, STRANGER.uid])));
      await assertFails(getDoc(doc(asUser(STRANGER.uid, STRANGER.email), "trips/t3")));
    });

    it("stops members from hijacking or deleting someone else's trip", async () => {
      const mine = asUser(OWNER.uid, OWNER.email);
      const theirs = asUser(PARTNER.uid, PARTNER.email);
      await assertSucceeds(setDoc(doc(mine, "trips/t4"), trip([OWNER.uid, PARTNER.uid])));
      await assertFails(setDoc(doc(theirs, "trips/t4"), trip([PARTNER.uid], PARTNER.uid)));
      await assertFails(deleteDoc(doc(theirs, "trips/t4")));
      await assertFails(setDoc(doc(theirs, "trips/t5"), trip([OWNER.uid])));
    });

    it("shares wallet documents only with their viewers", async () => {
      const mine = asUser(OWNER.uid, OWNER.email);
      const theirs = asUser(PARTNER.uid, PARTNER.email);
      const w = (viewers: string[]) => ({ ownerUid: OWNER.uid, viewerUids: viewers, name: "Passport" });
      await assertSucceeds(setDoc(doc(mine, "wallet/private"), w([OWNER.uid])));
      await assertSucceeds(setDoc(doc(mine, "wallet/shared"), w([OWNER.uid, PARTNER.uid])));
      await assertSucceeds(setDoc(doc(mine, "wallet/private/chunks/c0"), { i: 0 }));
      await assertFails(getDoc(doc(theirs, "wallet/private")));
      await assertFails(getDoc(doc(theirs, "wallet/private/chunks/c0")));
      await assertSucceeds(getDoc(doc(theirs, "wallet/shared")));
      await assertFails(deleteDoc(doc(theirs, "wallet/shared")));
      await assertFails(setDoc(doc(theirs, "wallet/forged"), w([PARTNER.uid])));
    });

    it("lets people write only their own directory entry", async () => {
      const mine = asUser(OWNER.uid, OWNER.email);
      await assertSucceeds(setDoc(doc(mine, `directory/${OWNER.email}`), { uid: OWNER.uid, name: "Sam" }));
      await assertFails(setDoc(doc(mine, `directory/${PARTNER.email}`), { uid: OWNER.uid }));
      await assertSucceeds(getDoc(doc(asUser(PARTNER.uid, PARTNER.email), `directory/${OWNER.email}`)));
      await assertFails(getDoc(doc(env.unauthenticatedContext().firestore(), `directory/${OWNER.email}`)));
    });

    it("lets approved people set API keys but never read them", async () => {
      const mine = asUser(OWNER.uid, OWNER.email);
      await assertSucceeds(setDoc(doc(mine, "config/integrations"), { aerodataboxKey: "secret" }, { merge: true }));
      await assertFails(getDoc(doc(mine, "config/integrations")));
      await assertFails(setDoc(doc(asUser(STRANGER.uid, STRANGER.email), "config/integrations"), { k: "x" }));
    });
  });

  describe("people and install-wide settings", () => {
    it("lets admins manage who can sign in, and nobody else", async () => {
      const admin = asUser(OWNER.uid, OWNER.email);
      const member = asUser(PARTNER.uid, PARTNER.email);
      await assertSucceeds(getDoc(doc(member, `access/${PARTNER.email}`)));
      await assertFails(getDoc(doc(member, `access/${OWNER.email}`)));
      await assertFails(setDoc(doc(member, `access/${PARTNER.email}`), { role: "admin" }));
      await assertFails(setDoc(doc(member, `access/${STRANGER.email}`), { role: "member" }));
      await assertSucceeds(getDocs(collection(admin, "access")));
      await assertFails(setDoc(doc(admin, "access/Mixed@Case.dev"), { role: "member" }));
      await assertFails(setDoc(doc(admin, `access/${STRANGER.email}`), { role: "owner" }));
      await assertSucceeds(setDoc(doc(admin, `access/${STRANGER.email}`), { role: "member" }));
      // Now the stranger can use the app.
      await assertSucceeds(setDoc(doc(asUser(STRANGER.uid, STRANGER.email), `users/${STRANGER.uid}`), { a: 1 }));
      await assertSucceeds(deleteDoc(doc(admin, `access/${STRANGER.email}`)));
      await assertFails(setDoc(doc(asUser(STRANGER.uid, STRANGER.email), `users/${STRANGER.uid}`), { a: 2 }));
      // An admin can't remove themselves.
      await assertFails(deleteDoc(doc(admin, `access/${OWNER.email}`)));
    });
    it("lets only admins change install-wide settings", async () => {
      const admin = asUser(OWNER.uid, OWNER.email);
      const member = asUser(PARTNER.uid, PARTNER.email);
      await assertFails(setDoc(doc(member, "config/integrations"), { aerodataboxKey: "x" }, { merge: true }));
      await assertFails(setDoc(doc(member, "config/meals"), { provider: "claude" }, { merge: true }));
      await assertFails(setDoc(doc(member, "config/app"), { timeZone: "UTC" }));
      await assertSucceeds(setDoc(doc(admin, "config/meals"), { provider: "claude" }, { merge: true }));
      await assertSucceeds(setDoc(doc(admin, "config/app"), { timeZone: "UTC" }));
      await assertSucceeds(getDoc(doc(member, "config/app")));
      await assertFails(getDoc(doc(member, "config/setup")));
    });
  });

  it("denies everything outside /users", async () => {
    const db = asUser(OWNER.uid, OWNER.email);
    await assertFails(setDoc(doc(db, "config/global"), { a: 1 }));
  });
});
