// A stand-in for a real CLI, used only by tests. Usage: node fake-cli.mjs <mode> [pidFile]
//   echo   reads one agy stream-json line from stdin and answers with its content
//   hang   starts a grandchild, writes its pid to pidFile, then never exits
//   busy   reports a server error and hangs, until it has been started <okAfter> times (counted in pidFile);
//          start number <workAt> uses a tool before the error
//   quota  fails the way a used-up allowance might
import { spawn } from "node:child_process";
import { appendFileSync, readFileSync, writeFileSync } from "node:fs";

const [mode, pidFile, okAfter, workAt] = process.argv.slice(2);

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
} else if (mode === "busy") {
  appendFileSync(pidFile, "x");
  const say = (event) => process.stdout.write(JSON.stringify(event) + "\n");
  say({ event: "init", init: {} });
  if (readFileSync(pidFile, "utf8").length >= Number(okAfter)) {
    say({ event: "result", result: { status: "SUCCESS", response: "Tamam." } });
  } else {
    if (readFileSync(pidFile, "utf8").length === Number(workAt)) {
      say({ event: "step_update", step_update: { step_type: "tool", state: "ACTIVE", tool_name: "list_dir" } });
    }
    say({ event: "step_update", step_update: { step_type: "error_message", state: "DONE" } });
    setInterval(() => {}, 1000);
  }
} else if (mode === "quota") {
  process.stderr.write("Error: You have reached your weekly limit. Resets at 2027-01-01T10:00:00Z\n");
  process.exit(1);
}
