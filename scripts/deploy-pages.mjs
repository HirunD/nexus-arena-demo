// Builds the site for GitHub Pages and force-pushes dist/ to the gh-pages branch.
// Usage: npm run deploy
import { execSync } from "node:child_process";
import { writeFileSync, rmSync } from "node:fs";

const run = (cmd, opts = {}) => execSync(cmd, { stdio: "inherit", ...opts });
const out = (cmd) => execSync(cmd).toString().trim();

const remote = out("git remote get-url origin");
const repo = remote.replace(/\.git$/, "").split("/").pop();

run("npm run build", { env: { ...process.env, BASE_PATH: `/${repo}/` } });
writeFileSync("dist/.nojekyll", "");

rmSync("dist/.git", { recursive: true, force: true });
const author = out("git config user.name");
const email = out("git config user.email");
const git = (args) => run(`git ${args}`, { cwd: "dist" });
git("init -q -b gh-pages");
git("add -A");
git(`-c user.name="${author}" -c user.email="${email}" commit -q -m "Deploy ${new Date().toISOString()}"`);
git(`push -f -q ${remote} gh-pages`);
rmSync("dist/.git", { recursive: true, force: true });

console.log(`\nDeployed. Live in about a minute: https://${remote.split("/").at(-2).toLowerCase()}.github.io/${repo}/`);
