/**
 * npm run validate:content [dir]
 * Validates every content pack and exits non-zero with a readable list of errors.
 */
import { formatContentErrors, validateContentDir } from '../src/content/loader';

const dir = process.argv[2] ?? 'content';
const { content, errors, fileCount } = validateContentDir(dir);

if (errors.length > 0) {
  console.error(`\nContent validation FAILED — ${errors.length} error(s) in ${dir}/\n`);
  console.error(formatContentErrors(errors));
  console.error('');
  process.exit(1);
}

console.log(
  `Content OK — ${fileCount} file(s): ${content!.events.size} events, ${content!.grammarRules.size} grammar rules, ` +
    `${content!.timeline.size} timeline events, ${content!.economics.length} economic series, ` +
    `${content!.laws.size} laws, ${content!.offices.length} office lists.`,
);
