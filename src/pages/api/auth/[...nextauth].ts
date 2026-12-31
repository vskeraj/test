import NextAuth, { type NextAuthOptions } from "next-auth";
import CredentialsProvider from "next-auth/providers/credentials";
import GoogleProvider from "next-auth/providers/google";
import FacebookProvider from "next-auth/providers/facebook";
import bcrypt from "bcryptjs";
import dbConnect from "@/lib/mongodb";
import User from "@/models/User";

// Only register an OAuth provider when its credentials are actually configured,
// so the app never ships with placeholder "fake" credentials.
const oauthProviders: NextAuthOptions["providers"] = [];
if (process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET) {
  oauthProviders.push(GoogleProvider({
    clientId: process.env.GOOGLE_CLIENT_ID,
    clientSecret: process.env.GOOGLE_CLIENT_SECRET,
  }));
}
if (process.env.FACEBOOK_CLIENT_ID && process.env.FACEBOOK_CLIENT_SECRET) {
  oauthProviders.push(FacebookProvider({
    clientId: process.env.FACEBOOK_CLIENT_ID,
    clientSecret: process.env.FACEBOOK_CLIENT_SECRET,
  }));
}

export const authOptions: NextAuthOptions = {
  // Never fall back to a hardcoded secret in production; NextAuth will reject
  // requests with MissingSecret if NEXTAUTH_SECRET is omitted.
  secret: process.env.NEXTAUTH_SECRET,
  providers: [
    ...oauthProviders,
    CredentialsProvider({
      name: "Credentials",
      credentials: { email: { type: "text" }, password: { type: "password" } },
      async authorize(credentials) {
        await dbConnect();
        const normalizedEmail = credentials?.email?.trim().toLowerCase();
        if (!normalizedEmail || !credentials?.password) return null;
        const user = await User.findOne({ email: normalizedEmail }).select("+password");
        if (user && user.password && bcrypt.compareSync(credentials.password, user.password)) {
          return { id: user._id.toString(), email: user.email, name: user.name, role: user.role || "user" };
        }
        return null; // For assignment test
      }
    })
  ],
  callbacks: {
    async signIn({ user, account, profile }) {
      if (!account || account.provider === "credentials") {
        return true;
      }

      const normalizedEmail = user.email?.trim().toLowerCase();
      if (!normalizedEmail) {
        return false;
      }

      const emailVerified = (profile as { email_verified?: boolean } | undefined)?.email_verified;
      if (account.provider === "google" && emailVerified !== true) {
        return false;
      }

      // Prevent unverified OAuth providers from silently taking over existing
      // password-based or admin accounts sharing the same email address.
      await dbConnect();
      const existing = await User.findOne({ email: normalizedEmail }).select("+password");
      if (existing && (existing.password || existing.role === "admin") && emailVerified !== true) {
        return "/login?error=OAuthAccountNotLinked";
      }

      return true;
    },
    async jwt({ token, user, account, trigger, session }) {
      if (user) {
        if (account && account.provider !== "credentials") {
          // OAuth sign-in: ensure a Mongo user exists so favorites/orders
          // (which key off a Mongo _id) work for OAuth users too.
          await dbConnect();
          const normalizedEmail = (user.email || "").trim().toLowerCase();
          const dbUser = await User.findOneAndUpdate(
            { email: normalizedEmail },
            { $setOnInsert: { email: normalizedEmail, name: user.name, role: "user" } },
            { upsert: true, new: true }
          );
          token.id = dbUser._id.toString();
          token.role = dbUser.role;
          token.name = dbUser.name;
        } else {
          token.role = user.role;
          token.id = user.id;
          token.name = user.name;
        }
      }
      // Client called useSession().update({ name }) after a profile save.
      if (trigger === "update" && session?.name) {
        token.name = session.name;
      }
      return token;
    },
    async session({ session, token }) {
      if (session.user) {
        session.user.role = token.role;
        session.user.id = token.id;
        session.user.name = token.name as string;
      }
      return session;
    }
  },
  pages: { signIn: '/login' }
};

export default NextAuth(authOptions);
