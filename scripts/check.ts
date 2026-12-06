// Comando de terminal (Requirement 11).
// Uso: npm run check -- [--json] [dominio ...]
import { runCheckCli } from '@/lib/checker/cli';
import { createCertChecker } from '@/lib/checker/service';

const checker = createCertChecker({ now: () => new Date() });

process.exitCode = await runCheckCli(process.argv.slice(2), checker, {
  out: (text) => console.log(text),
  err: (text) => console.error(text),
});
