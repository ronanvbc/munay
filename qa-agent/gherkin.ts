import { QA_CATALOG_LIMITS, type QaScenario } from '../shared/qaAgent';

export interface ParsedFeature {
  name: string;
  tags: string[];
  scenarios: QaScenario[];
}

const clip = (s: string) => s.slice(0, QA_CATALOG_LIMITS.text);

/** Tags de una línea `@smoke @api # comentario` (sin repetir, como mucho los del límite). */
function tagsOf(line: string): string[] {
  const beforeComment = line.split(/\s#/)[0];
  return beforeComment
    .split(/\s+/)
    .filter((t) => /^@\S+$/.test(t))
    .map(clip);
}

const addTags = (into: string[], more: string[]) => {
  for (const t of more) if (!into.includes(t) && into.length < QA_CATALOG_LIMITS.tagsPerItem) into.push(t);
};

/**
 * Lee lo necesario de un archivo Gherkin (Karate): nombre de la Feature, sus tags y sus escenarios
 * con su línea, sus tags y si son `Scenario Outline`. No interpreta los pasos. Ignora el texto
 * dentro de bloques `"""` o ``` (Karate los usa para JSON, que puede contener «Scenario:»).
 */
export function parseFeature(text: string): ParsedFeature {
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/);
  let name = '';
  const tags: string[] = [];
  const scenarios: QaScenario[] = [];
  let pending: string[] = [];
  let fence: string | null = null;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (fence) {
      if (line.startsWith(fence)) fence = null;
      continue;
    }
    if (line.startsWith('"""') || line.startsWith('```')) {
      fence = line.slice(0, 3);
      continue;
    }
    if (!line || line.startsWith('#')) continue;
    if (line.startsWith('@')) {
      addTags(pending, tagsOf(line));
      continue;
    }
    const feature = /^Feature:\s*(.*)$/.exec(line);
    if (feature) {
      name = clip(feature[1].trim());
      addTags(tags, pending);
      pending = [];
      continue;
    }
    const scenario = /^(Scenario Outline|Scenario Template|Scenario|Example):\s*(.*)$/.exec(line);
    if (scenario) {
      if (scenarios.length < QA_CATALOG_LIMITS.scenariosPerFeature) {
        const own: string[] = [];
        addTags(own, pending);
        scenarios.push({ name: clip(scenario[2].trim()), line: i + 1, tags: own, outline: scenario[1] !== 'Scenario' && scenario[1] !== 'Example' });
      }
      pending = [];
      continue;
    }
    // Background, Examples, Rule…: los tags que hubiera delante no son de un escenario.
    if (/^(Background|Examples|Scenarios|Rule):/.test(line)) pending = [];
  }
  return { name, tags, scenarios };
}
