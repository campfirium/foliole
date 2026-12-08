import type { Node } from '../features/nodes/model/nodeTypes';

export interface DemoSampleArticleDefinition {
  readonly content: string;
  readonly id: string;
  readonly openingText: string;
  readonly title: string;
}

export const DEMO_RULE_OF_72_IMAGE_KEY = 'e54c7c5cb4a830848fda2344084a4f89ac031e7d0f7838eeeaa9f7b16148d96b.png';

export const DEMO_SAMPLE_ARTICLES: readonly DemoSampleArticleDefinition[] = [
  {
    id: 'demo-sample-rule-of-72',
    title: 'The Rule of 72: How Compound Growth Works',
    openingText: 'Human intuition expects steady linear growth, which makes compounding easy to underestimate over decades.',
    content: `# The Rule of 72: How Compound Growth Works

Human intuition naturally expects steady, linear change. Compound growth works differently: each period’s gain is added to the base, so the next period grows on top of a larger total.

$$
A = P(1 + r)^n
$$

Here $P$ is the starting amount, $r$ is the growth rate per period, and $n$ is the number of periods.

![Compound vs. simple growth at 6% per year](asset://${DEMO_RULE_OF_72_IMAGE_KEY})

## Estimating doubling time in your head

To find out how many years an investment takes to double, you do not need a calculator. The **Rule of 72** gives a quick mental shortcut: divide 72 by the annual percentage rate $r$.

$$
t \\approx \\frac{72}{r}
$$

At 6% per year, $72 / 6 = 12$ years to double. Over 36 years, a starting sum of 1,000 doubles three times—to 8,147—whereas simple 6% interest reaches only 3,160.

## Why 72 works so well

Exact doubling requires solving $(1 + r)^t = 2$, which gives $t = \\frac{\\ln 2}{\\ln(1 + r)}$. Since $\\ln 2 \\approx 0.693$, the continuous doubling rule is roughly 69.3. Replacing 69.3 with 72 both compensates for annual compounding around typical interest rates (6%–10%) and makes mental division easy because 72 is divisible by 2, 3, 4, 6, 8, 9, and 12.

| Annual rate | Rule of 72 estimate | Exact doubling time |
| --- | --- | --- |
| 3% | 24.0 years | 23.4 years |
| 6% | 12.0 years | 11.9 years |
| 8% | 9.0 years | 9.0 years |
| 10% | 7.2 years | 7.3 years |
| 12% | 6.0 years | 6.1 years |`
  }
];

export function createDemoSampleArticleNodes(parentNodeId: string, timestamp: string): Node[] {
  return DEMO_SAMPLE_ARTICLES.map((article) => ({
    id: article.id,
    parentNodeId,
    kind: 'topic',
    title: article.title,
    isTitleManual: true,
    content: article.content,
    openingText: article.openingText,
    reveal: null,
    review: null,
    reading: null,
    bodyStatus: 'ready',
    hasContent: true,
    createdAt: timestamp,
    updatedAt: timestamp
  }));
}
