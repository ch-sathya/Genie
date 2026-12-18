import { join } from "node:path";
import { targets, type Settings } from "../domain/types.js";
import { home } from "../domain/fs.js";
import { isolated, mount, images } from "../sandbox/index.js";

// Database files and its Unix socket live only in the sandbox's ephemeral /tmp.
const startPostgres = `
cp -r /postgres /tmp/pg
ln -sf libpq.so.5.17 /tmp/pg/lib/libpq.so.5
for lib in libicudata libicui18n libicuuc; do
 ln -sf "$lib.so.60.2" "/tmp/pg/lib/$lib.so.60"
done
export LD_LIBRARY_PATH=/tmp/pg/lib
/tmp/pg/bin/initdb --no-locale --encoding=UTF8 --auth=trust -U postgres -D /tmp/data
/tmp/pg/bin/pg_ctl -D /tmp/data -o "-k /tmp -h 127.0.0.1" -l /tmp/postgres.log -w start
unset LD_LIBRARY_PATH
`;

export async function build(dir: string, c: Settings, signal: AbortSignal) {
  const t = targets(c);
  const image = t.python && !t.web ? images.python : images.node;
  const pg = t.api && c.project.database === "postgresql";
  const options = [
    ...mount(dir, "/input"),
    "-w",
    "/tmp",
    "-e",
    "AWS_EXECUTION_ENV=AWS_Lambda_nodejs22.x",
    "-e",
    "npm_config_offline=true",
    "-e",
    "npm_config_cache=/tmp/cache",
    "-e",
    "UV_CACHE_DIR=/tmp/cache",
    "-e",
    "UV_OFFLINE=1",
  ];
  if (pg)
    options.push(
      ...mount(
        join(home, "node_modules/@embedded-postgres/linux-x64/native"),
        "/postgres",
      ),
      "-e",
      "DATABASE_URL=postgresql://postgres@127.0.0.1:5432/postgres",
    );
  return isolated(
    image,
    options,
    [
      "sh",
      "-ec",
      `${pg ? startPostgres : ""}
cp -r /cache /tmp/cache
cp -r /input /tmp/repo
cd /tmp/repo
sh /input/verify.sh`,
    ],
    signal,
    pg,
  );
}
