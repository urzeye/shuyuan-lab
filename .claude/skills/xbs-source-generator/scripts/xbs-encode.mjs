#!/usr/bin/env node

/**
 * XXTEA 加密 — 将 JSON 书源文件转为 .xbs 二进制文件。
 * 算法与 src/lib/xxtea.ts 完全一致，放在 skill 内保持 skill 自包含。
 *
 * 用法: node xbs-encode.mjs [--allow-external] <input.json> [output.xbs]
 * 默认输出: 同目录下同名 .xbs
 * 安全约束: 默认仅允许在项目 .runtime/ 目录内读写；独立 CLI 模式可显式传入 --allow-external，
 *           但任何情况下均禁止覆盖项目源码目录。
 */

import { existsSync } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const DELTA = 0x9e3779b9;

const KEY_BYTES = new Uint8Array([
  0xe5, 0x87, 0xbc, 0xe8, 0xa4, 0x86, 0xe6, 0xbb, 0xbf, 0xe9, 0x87, 0x91, 0xe6,
  0xba, 0xa1, 0xe5,
]);

const PROTECTED_PROJECT_ENTRIES = [
  "src",
  "server",
  "scripts",
  "public",
  "assets",
  ".claude",
  ".git",
  ".github",
  "node_modules",
  "package.json",
  "pnpm-lock.yaml",
  "vite.config.ts",
  ".env",
  ".env.example",
  "index.html",
  "README.md",
];

function findProjectRoot(startDir) {
  let dir = startDir;
  while (true) {
    if (existsSync(path.join(dir, "package.json"))) return dir;
    const parent = path.dirname(dir);
    if (parent === dir) return null;
    dir = parent;
  }
}

function isInsideDir(targetPath, dirPath) {
  const resolvedTarget = path.resolve(targetPath);
  const resolvedDir = path.resolve(dirPath);
  return (
    resolvedTarget === resolvedDir ||
    resolvedTarget.startsWith(`${resolvedDir}${path.sep}`)
  );
}

function assertSafePaths(inputPath, outputPath, allowExternal) {
  const scriptDir = path.dirname(fileURLToPath(import.meta.url));
  const projectRoot = findProjectRoot(scriptDir);

  if (!outputPath.toLowerCase().endsWith(".xbs")) {
    throw new Error("输出文件必须以 .xbs 结尾");
  }

  if (projectRoot) {
    for (const protectedEntry of PROTECTED_PROJECT_ENTRIES) {
      const protectedPath = path.join(projectRoot, protectedEntry);
      if (isInsideDir(outputPath, protectedPath)) {
        throw new Error(`禁止写入受保护的项目路径: ${protectedEntry}`);
      }
    }

    if (!allowExternal) {
      const runtimeDir = path.join(projectRoot, ".runtime");
      if (
        !isInsideDir(inputPath, runtimeDir) ||
        !isInsideDir(outputPath, runtimeDir)
      ) {
        throw new Error(
          "默认仅允许在项目 .runtime/ 目录内读写文件；独立 CLI 使用外部路径请显式传入 --allow-external",
        );
      }
    }
  }
}

function toU32(bytes) {
  const arr = new Uint32Array(Math.ceil(bytes.length / 4));
  for (let i = 0; i < bytes.length; i++)
    arr[i >>> 2] |= bytes[i] << ((i & 3) << 3);
  return arr;
}

function toBytes(arr, len) {
  const b = new Uint8Array(len);
  for (let i = 0; i < len; i++) b[i] = (arr[i >>> 2] >>> ((i & 3) << 3)) & 0xff;
  return b;
}

function mx(sum, y, z, p, e, k) {
  return (
    ((((z >>> 5) ^ (y << 2)) + ((y >>> 3) ^ (z << 4))) ^
      ((sum ^ y) + (k[(p & 3) ^ e] ^ z))) >>>
    0
  );
}

function encrypt(v, k) {
  const n = v.length;
  if (n < 2) return;
  let z = v[n - 1], y, e, sum = 0;
  const q = Math.floor(6 + 52 / n);
  for (let round = 0; round < q; round++) {
    sum = (sum + DELTA) >>> 0;
    e = (sum >>> 2) & 3;
    for (let p = 0; p < n - 1; p++) {
      y = v[p + 1];
      v[p] = (v[p] + mx(sum, y, z, p, e, k)) >>> 0;
      z = v[p];
    }
    y = v[0];
    v[n - 1] = (v[n - 1] + mx(sum, y, z, n - 1, e, k)) >>> 0;
    z = v[n - 1];
  }
}

const KEY = toU32(KEY_BYTES);

async function main() {
  const rawArgs = process.argv.slice(2);
  let allowExternal = false;
  const positional = [];

  for (const arg of rawArgs) {
    if (arg === "--allow-external") {
      allowExternal = true;
    } else if (arg.startsWith("--")) {
      throw new Error(`未知参数: ${arg}`);
    } else {
      positional.push(arg);
    }
  }

  if (positional.length < 1 || positional.length > 2) {
    console.error("用法: node xbs-encode.mjs [--allow-external] <input.json> [output.xbs]");
    process.exit(1);
  }

  const inputPath = path.resolve(positional[0]);
  const outputPath = positional[1]
    ? path.resolve(positional[1])
    : inputPath.replace(/\.json$/i, "") + ".xbs";

  assertSafePaths(inputPath, outputPath, allowExternal);

  const jsonStr = await readFile(inputPath, "utf8");
  let parsed;
  try {
    parsed = JSON.parse(jsonStr);
  } catch (error) {
    throw new Error(
      `输入文件不是合法的 JSON: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
  if (!parsed || typeof parsed !== "object") {
    throw new Error("输入 JSON 必须是书源对象或书源字典");
  }

  const jsonBytes = new TextEncoder().encode(jsonStr);
  const bufLen = jsonBytes.length;
  const n4 = Math.ceil(bufLen / 4);
  const padded = new Uint8Array(n4 * 4 + 4);
  padded.set(jsonBytes);
  padded[n4 * 4] = (bufLen >>> 0) & 0xff;
  padded[n4 * 4 + 1] = (bufLen >>> 8) & 0xff;
  padded[n4 * 4 + 2] = (bufLen >>> 16) & 0xff;
  padded[n4 * 4 + 3] = (bufLen >>> 24) & 0xff;

  const v = toU32(padded);
  encrypt(v, KEY);
  const result = toBytes(v, padded.length);

  await writeFile(outputPath, result);
  console.log(outputPath);
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
