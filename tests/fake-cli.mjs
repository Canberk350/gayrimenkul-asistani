// A stand-in for a real CLI, used only by tests. Usage: node fake-cli.mjs <mode> [pidFile]
//   echo   reads one agy stream-json line from stdin and answers with its content
//   hang   starts a grandchild, writes its pid to pidFile, then never exits
//   quota  fails the way a used-up allowance might
import { spawn } from "node:child_process";
import { writeFileSync } from "node:fs";

const [mode, pidFile] = process.argv.slice(2);

if (mode === "echo") {
  let input = "";
  process.stdin.setEncoding("utf8");
  process.stdin.on("data", (chunk) => (input += chunk));
  process.stdin.on("end", () => {
    const content = JSON.parse(input.trim()).message.content;
    process.stdout.write(JSON.stringify({ event: "init", init: { tools: [] } }) + "\n");
    process.stdout.write(
      JSON.stringify({ event: "result", result: { status: "SUCCESS", response: content } }) + "\n",
    );
  });
} else if (mode === "hang") {
  const child = spawn(process.execPath, ["-e", "setInterval(() => {}, 1000)"], { stdio: "ignore" });
  writeFileSync(pidFile, String(child.pid));
  setInterval(() => {}, 1000);
} else if (mode === "quota") {
  process.stderr.write("Error: You have reached your weekly limit. Resets at 2027-01-01T10:00:00Z\n");
  process.exit(1);
}
