import { defineConfig } from 'drizzle-kit';

if(!process.env.DATABASE_URL){
    throw new Error("DB env not found");
}

export default defineConfig({
    schema: "./src/db/schema.js",
    out: "./drizzle",
    dialect: "postgresql",
    dbCredentials: {
        url: process.env.DATABASE_URL,
    }
});