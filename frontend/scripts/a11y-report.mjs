import fs from "node:fs";
import path from "node:path";

const projectRoot = process.cwd();
const reportDir = path.join(projectRoot, "playwright-report");
const inputPath = path.join(reportDir, "accessibility-results.json");
const outputPath = path.join(reportDir, "accessibility-summary.json");
const playwrightResultsPath = path.join(reportDir, "results.json");
const matrixOutputPath = path.join(reportDir, "browser-matrix-summary.json");

function collectPlaywrightFailures(report) {
  const failures = [];

  const walkSuite = (suite, projectName) => {
    if (!suite || typeof suite !== "object") return;

    const currentProject = suite.projectName ?? projectName ?? "unknown";

    if (Array.isArray(suite.specs)) {
      for (const spec of suite.specs) {
        const specTitle = spec.title ?? "untitled";
        const file = spec.file ?? suite.file ?? "unknown";

        for (const test of spec.tests ?? []) {
          const results = Array.isArray(test.results) ? test.results : [];
          const failed = results.some((result) => result.status && result.status !== "passed" && result.status !== "skipped");
          if (!failed) continue;

          const lastResult = results[results.length - 1] ?? {};
          const errors = (lastResult.errors ?? []).map((error) => error.message ?? String(error));
          const attachments = (lastResult.attachments ?? [])
            .filter((attachment) => attachment.path)
            .map((attachment) => ({
              name: attachment.name ?? "attachment",
              path: path.relative(projectRoot, attachment.path),
            }));

          failures.push({
            project: currentProject,
            browser: test.projectName ?? currentProject,
            platform: process.platform,
            file,
            title: specTitle,
            testTitle: test.title ?? specTitle,
            status: lastResult.status ?? "failed",
            durationMs: lastResult.duration ?? 0,
            errors,
            attachments,
          });
        }
      }
    }

    for (const child of suite.suites ?? []) {
      walkSuite(child, currentProject);
    }
  };

  for (const suite of report.suites ?? []) {
    walkSuite(suite, suite.projectName);
  }

  return failures;
}

function writeBrowserMatrixSummary() {
  if (!fs.existsSync(playwrightResultsPath)) {
    console.log(
      `No Playwright JSON results found at ${path.relative(projectRoot, playwrightResultsPath)}. Skipping browser matrix summary.`
    );
    return;
  }

  let report;
  try {
    report = JSON.parse(fs.readFileSync(playwrightResultsPath, "utf8"));
  } catch (error) {
    console.error(`Failed to parse Playwright JSON results: ${error.message}`);
    return;
  }

  const failures = collectPlaywrightFailures(report);
  const byProject = {};
  const byPlatform = {};

  for (const failure of failures) {
    byProject[failure.project] = byProject[failure.project] ?? [];
    byProject[failure.project].push(failure);

    byPlatform[failure.platform] = byPlatform[failure.platform] ?? [];
    byPlatform[failure.platform].push(failure);
  }

  const summary = {
    generatedAt: new Date().toISOString(),
    totalFailures: failures.length,
    projects: Object.keys(byProject).sort(),
    platforms: Object.keys(byPlatform).sort(),
    failuresByProject: Object.fromEntries(
      Object.entries(byProject)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([project, items]) => [project, items])
    ),
    failuresByPlatform: Object.fromEntries(
      Object.entries(byPlatform)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([platform, items]) => [platform, items])
    ),
    failures,
  };

  fs.mkdirSync(reportDir, { recursive: true });
  fs.writeFileSync(matrixOutputPath, `${JSON.stringify(summary, null, 2)}\n`, "utf8");

  if (failures.length === 0) {
    console.log("Browser matrix report: no failures found.");
  } else {
    console.log(`Browser matrix report: ${failures.length} failure(s) found.`);
    console.log(`Summary written to ${path.relative(projectRoot, matrixOutputPath)}`);
  }
}

function collectResults(report) {
  const violations = [];

  const walk = (node) => {
    if (!node) return;

    if (Array.isArray(node)) {
      node.forEach(walk);
      return;
    }

    if (typeof node !== "object") return;

    if (node.violations && Array.isArray(node.violations)) {
      violations.push(...node.violations);
    }

    for (const value of Object.values(node)) {
      walk(value);
    }
  };

  walk(report);

  return violations.map((violation) => ({
    id: violation.id,
    impact: violation.impact ?? "unknown",
    description: violation.help,
    nodes: violation.nodes?.length ?? 0,
  }));
}

writeBrowserMatrixSummary();

if (!fs.existsSync(inputPath)) {
  console.log(
    `No accessibility report found at ${path.relative(projectRoot, inputPath)}. Run the a11y suite first.`
  );
  process.exit(1);
}

const report = JSON.parse(fs.readFileSync(inputPath, "utf8"));
const violations = collectResults(report);
const summary = {
  generatedAt: new Date().toISOString(),
  totalViolations: violations.length,
  violations: violations.sort((a, b) => {
    const order = { critical: 0, serious: 1, moderate: 2, minor: 3, unknown: 4 };
    return (order[a.impact] ?? 99) - (order[b.impact] ?? 99);
  }),
};

fs.mkdirSync(reportDir, { recursive: true });
fs.writeFileSync(outputPath, `${JSON.stringify(summary, null, 2)}\n`, "utf8");

if (violations.length === 0) {
  console.log("Accessibility report: no issues found.");
} else {
  console.log(`Accessibility report: ${violations.length} issue(s) found.`);
  console.log(`Summary written to ${path.relative(projectRoot, outputPath)}`);
}
