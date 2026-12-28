import readline from 'node:readline';
import { MongoClient } from 'mongodb';
import { MongoJobRepository } from './mongodb-repositories.js';

const required = (name) => {
  const value = process.env[name];
  if (!value) throw new Error(`missing_${name}`);
  return value;
};

const send = (message) => process.stdout.write(`${JSON.stringify(message)}\n`);
let client;
let invoked = false;

try {
  const uri = required('PH02_MONGO_URI');
  const databaseName = required('PH02_DB_NAME');
  if (!/^digimind_b0_[a-f0-9]{32}$/.test(databaseName) || !uri.includes(databaseName)) {
    throw new Error('unsafe_test_database');
  }
  const scope = JSON.parse(required('PH02_SCOPE'));
  const claim = JSON.parse(required('PH02_CLAIM'));
  client = new MongoClient(uri, { serverSelectionTimeoutMS: 5000 });
  await client.connect();
  const database = client.db(databaseName);
  const repository = new MongoJobRepository({ database });

  send({ type: 'ready', pid: process.pid });
  const input = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
  let released = false;
  for await (const line of input) {
    let message;
    try { message = JSON.parse(line); }
    catch { throw new Error('invalid_parent_message'); }
    if (message.type !== 'release' || released) throw new Error('invalid_release_protocol');
    released = true;
    invoked = true;
    const job = await repository.acquireClaim(scope, claim);
    send({ type: 'result', ok: true, pid: process.pid, claim, job });
    break;
  }
  if (!released) throw new Error('parent_closed_before_release');
  input.close();
} catch (error) {
  send({ type: 'error', ok: false, pid: process.pid, invoked, error: error?.message || String(error) });
  process.exitCode = 1;
} finally {
  await client?.close().catch(() => {});
}
