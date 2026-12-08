/**
 * Sets a new password for an existing account — for when the admin password
 * is forgotten, since the site has no "forgot password" page.
 *
 * The password is asked for on the terminal, hidden as it is typed and asked
 * twice, so it never appears in a command, the shell history or a log. It is
 * stored the same way the site stores passwords (bcrypt, 12 rounds), and the
 * account's email is marked verified so it can sign in.
 *
 * Usage (on the server, in the app folder):
 *   node scripts/set-password.mjs someone@example.com
 */

import readline from "node:readline";
import bcrypt from "bcryptjs";
import { PrismaClient } from "@prisma/client";

const MIN_PASSWORD_LENGTH = 8;
const BCRYPT_ROUNDS = 12;

/** Reads one line from the terminal without showing what is typed. */
function askHidden(question) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    rl._writeToOutput = (text) => {
      // Show the question itself, hide every character typed after it.
      if (text.startsWith(question)) rl.output.write(question);
      else if (text.includes("\n") || text.includes("\r")) rl.output.write("\n");
    };
    rl.question(question, (answer) => {
      rl.close();
      resolve(answer);
    });
  });
}

async function main() {
  const email = process.argv[2]?.trim().toLowerCase();
  if (!email) {
    console.error("Usage: node scripts/set-password.mjs <email>");
    process.exit(1);
  }

  const prisma = new PrismaClient();
  try {
    const user = await prisma.user.findUnique({ where: { email }, select: { id: true, isAdmin: true } });
    if (!user) {
      console.error(`No account with the email ${email}.`);
      process.exit(1);
    }

    const first = await askHidden("New password (hidden): ");
    if (first.length < MIN_PASSWORD_LENGTH) {
      console.error(`The password must be at least ${MIN_PASSWORD_LENGTH} characters. Nothing was changed.`);
      process.exit(1);
    }
    const second = await askHidden("Type it again: ");
    if (first !== second) {
      console.error("The two passwords do not match. Nothing was changed.");
      process.exit(1);
    }

    await prisma.user.update({
      where: { id: user.id },
      data: { passwordHash: await bcrypt.hash(first, BCRYPT_ROUNDS), emailVerified: new Date() },
    });
    console.log(`Password changed for ${email}${user.isAdmin ? " (admin)" : ""}. You can sign in now.`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
