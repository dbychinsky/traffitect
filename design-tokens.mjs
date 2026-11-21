import { writeFile } from 'node:fs/promises';
import process from 'node:process';
import {
    CssTokenConverter,
    DtcgListLoader,
    TokenChecker,
} from '@design-token-kit/core';

const tokenSource = './src/styles/tokens/tokens.json';
const outputPath = './src/styles/tokens/tokens.css';
const issues = await new TokenChecker().check([tokenSource]);

if (issues.some((issue) => issue.severity === 'error')) {
    process.stderr.write(`${JSON.stringify(issues)}\n`);
    process.exitCode = 1;
} else {
    const tokenList = await new DtcgListLoader().load([tokenSource]);
    const css = new CssTokenConverter().convertList(tokenList);
    await writeFile(outputPath, css);
}
