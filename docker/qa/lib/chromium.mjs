// Chromium headless controlado pelo protocolo DevTools: abrir telas, ler a página, clicar e ativar controles pelo teclado.
import { spawn } from "node:child_process";
import { readdirSync } from "node:fs";
import { origin, until } from "./harness.mjs";

export async function openChromium() {
  let browser;
  let socket;
  const chromium = readdirSync("/ms-playwright").find(file => file.startsWith("chromium_headless_shell-"));
  browser = spawn(`/ms-playwright/${chromium}/chrome-headless-shell-linux64/chrome-headless-shell`, [
    "--no-sandbox", "--no-proxy-server", "--window-size=1360,900", "--remote-debugging-port=9222", "about:blank",
  ], { stdio: "ignore" });
  const page = await until("Página Chromium de QA", async () => {
    const response = await fetch("http://127.0.0.1:9222/json/list");
    return (await response.json()).find(item => item.type === "page");
  });
  socket = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    socket.addEventListener("open", resolve, { once: true });
    socket.addEventListener("error", reject, { once: true });
  });
  let id = 0;
  const calls = new Map();
  socket.addEventListener("message", ({ data }) => {
    const reply = JSON.parse(data);
    calls.get(reply.id)?.(reply);
  });
  function command(method, params) {
    const call = ++id;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { calls.delete(call); reject(new Error(method)); }, 5_000);
      calls.set(call, reply => {
        clearTimeout(timer);
        calls.delete(call);
        if (reply.error) reject(new Error(reply.error.message));
        else resolve(reply.result);
      });
      socket.send(JSON.stringify({ id: call, method, params }));
    });
  }
  async function evaluate(expression) {
    const value = await command("Runtime.evaluate", { expression, returnByValue: true });
    if (value.exceptionDetails) throw new Error("Falha ao inspecionar a página Chromium.");
    return value.result.value;
  }
  const see = text => until(`Navegador deveria exibir: ${text}`, () => evaluate(`document.body.innerText.includes(${JSON.stringify(text)})`));
  const open = path => command("Page.navigate", { url: `${origin}${path}` });
  async function click(selectors, label) {
    const point = await until(`Controle esperado: ${label ?? selectors}`, () => evaluate(`(() => {
      const label = ${JSON.stringify(label ?? null)};
      const control = [...document.querySelectorAll(${JSON.stringify(selectors)})]
        .find(item => label === null || item.textContent.trim() === label);
      if (!control) return null;
      control.scrollIntoView({ behavior: 'instant', block: 'center' });
      const rect = control.getBoundingClientRect();
      const x = rect.x + rect.width / 2;
      const y = rect.y + rect.height / 2;
      return rect.width && rect.height && control.contains(document.elementFromPoint(x,y)) ? { x,y } : null;
    })()`));
    await command("Input.dispatchMouseEvent", { ...point, type: "mousePressed", button: "left", clickCount: 1 });
    await command("Input.dispatchMouseEvent", { ...point, type: "mouseReleased", button: "left", clickCount: 1 });
  }
  const labelledControl = (selector,label) =>
    `[...document.querySelectorAll(${JSON.stringify(selector)})].find(item=>item.textContent.trim()===${JSON.stringify(label)})`;
  async function activateControl(selector,label) {
    const control = labelledControl(selector,label);
    await until(`Controle disponível: ${label}`,()=>evaluate(`(() => {
      const item = ${control};
      if (!item) return false;
      item.focus();
      return document.activeElement === item;
    })()`));
    await command("Input.dispatchKeyEvent",{type:"keyDown",key:"Enter",code:"Enter",windowsVirtualKeyCode:13});
    await command("Input.dispatchKeyEvent",{type:"keyUp",key:"Enter",code:"Enter",windowsVirtualKeyCode:13});
  }
  async function activateTab(label) {
    const selector = 'main [role="tab"]';
    const findTab = labelledControl(selector,label);
    await activateControl(selector,label);
    await until(`Aba selecionada: ${label}`,()=>evaluate(`(${findTab})?.getAttribute('aria-selected')==='true'`));
  }
  return { browser, socket, command, evaluate, see, open, click, labelledControl, activateControl, activateTab };
}
