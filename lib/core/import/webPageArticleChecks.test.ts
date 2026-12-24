// @vitest-environment node
import { parseHTML } from 'linkedom';
import { expect, it } from 'vitest';

import { extractWebPageArticle } from './webPageArticle.js';

const LEGAL = '京ICP证100780号 网药械信息备字第00076号 增值电信业务经营许可证 互联网新闻信息服务许可编号 投诉处理大厅 违规内容举报。';
const POST = '今天把三年的阅读笔记重新整理了一遍，发现真正留下来的只有反复读过的那些。其余的都忘了，包括当时觉得很重要的内容，所以以后要少收藏、多重读。';

function extract(title: string, body: string) {
  const { document } = parseHTML(`<html><head><title>${title}</title></head><body>${body}</body></html>`);
  return extractWebPageArticle(document as unknown as Document, 'https://weibo.example/1/a');
}

it.each([
  ['a class name', `<div class="WB_footer S_bg2"><p>${LEGAL.repeat(3)}</p><p>${LEGAL.repeat(2)}</p></div>`],
  ['the footer element', `<footer><p>${LEGAL.repeat(3)}</p><p>${LEGAL.repeat(2)}</p></footer>`]
])('finds no article on an error page whose only text is a footer known by %s', (_name, footer) => {
  expect(extract('抱歉，出错啦', `<div><p>页面不存在</p></div>${footer}`)).toEqual({ kind: 'no-article' });
});

it('keeps the article of a page that has a footer, or a wrapper named after one', () => {
  const article = `<h1>阅读笔记</h1><p>${POST.repeat(3)}</p><p>${POST.repeat(2)}</p>`;
  expect(extract('阅读笔记', `<article>${article}</article><footer>${LEGAL}</footer>`)).toMatchObject({ kind: 'article' });
  expect(extract('阅读笔记', `<div class="footer">${article}</div>`)).toMatchObject({ kind: 'article' });
  expect(extract('阅读笔记', `<div class="page-with-footer"><p>${POST.repeat(3)}</p></div>`)).toMatchObject({ kind: 'article' });
});

it('names a post after its first sentence when the site gives every post one title', () => {
  const body = `<article><p>${POST.repeat(3)}</p></article>`;
  expect(extract('微博正文 - 微博', body)).toMatchObject({ title: '今天把三年的阅读笔记重新整理了一遍，发现真正留下来的只有反复读过的那些。' });
  expect(extract('阅读笔记 - 微博', body)).toMatchObject({ title: expect.stringContaining('阅读笔记') });
});

it('takes a short page that refuses access for no article, but not an article that mentions one', () => {
  const links = ['首页', '视频', '发现', '游戏', '注册'].map((name) => `<li><a href="/${name}">${name}</a></li>`).join('');
  const refusal = `<div><ul>${links}</ul><p>抱歉，你没有这篇文章的查看权限</p><p>错误码:110133，请返回上一页或稍后再试。</p></div>`;
  expect(extract('抱歉，出错啦', refusal)).toEqual({ kind: 'blocked' });
  expect(extract('阅读笔记', `<article><p>对方说我没有这篇文章的查看权限。</p><p>${POST.repeat(3)}</p></article>`)).toMatchObject({ kind: 'article' });
});
