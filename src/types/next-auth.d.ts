import type { DefaultSession } from "next-auth";

// Augment NextAuth's types with the custom `id` and `role` fields the app sets
// in the jwt/session callbacks, so they are accessible without `any` casts.
declare module "next-auth" {
  interface Session {
    user: {
      id?: string;
      role?: string;
    } & DefaultSession["user"];
  }

  interface User {
    role?: string;
  }
}

declare module "next-auth/jwt" {
  interface JWT {
    id?: string;
    role?: string;
    name?: string | null;
  }
}
