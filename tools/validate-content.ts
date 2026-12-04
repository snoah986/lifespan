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
    `${content!.laws.size} laws, ${content!.offices.length} office lists, ${content!.education.length} education systems, ` +
    `${content!.qualifications.length} qualification maps, ${content!.sportsPathways.length} sports pathways, ` +
    `${content!.justice.length} justice systems, ${content!.mediaRules.length} media rule sets, ` +
    `${content!.mediaRules.reduce((n, pack) => n + pack.timelineHooks.length, 0)} media timeline hooks, ` +
    `${content!.worldRules.reduce((n, pack) => n + pack.anchorRipples.length, 0)} anchor ripples, ` +
    `${content!.migrationRules.reduce((n, pack) => n + pack.rules.length, 0)} migration-era rules, ` +
    `${content!.migrationRules.reduce((n, pack) => n + pack.credentialEquivalences.length, 0)} credential equivalences.`,
);
