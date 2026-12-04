// Claude's replies, rendered. Every fenced block (an image, animation, voice or
// music prompt) gets its own copy button, so prompts go straight into the model.
import React, { useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { Check, Copy } from 'lucide-react';
import { useT } from '@/i18n';
import { cn } from '@/lib/utils';

const copyText = async (text: string) => {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
};

const textOf = (node: React.ReactNode): string => {
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(textOf).join('');
  if (React.isValidElement(node)) return textOf((node.props as { children?: React.ReactNode }).children);
  return '';
};

export const CopyButton: React.FC<{ text: string; className?: string; label?: string }> = ({ text, className, label }) => {
  const t = useT();
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      onClick={async () => {
        if (await copyText(text)) {
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        }
      }}
      className={cn(
        'inline-flex items-center gap-1 rounded-md border border-border bg-background px-2 py-1 text-xs text-muted-foreground hover:text-foreground',
        className,
      )}
    >
      {copied ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
      {copied ? t('Copied') : label ?? t('Copy')}
    </button>
  );
};

const PromptBlock: React.FC<{ children?: React.ReactNode }> = ({ children }) => {
  const text = textOf(children).replace(/\n$/, '');
  return (
    <div className="not-prose relative my-3 rounded-lg border border-border bg-secondary/40">
      <CopyButton text={text} className="absolute right-2 top-2" />
      <pre className="whitespace-pre-wrap break-words p-3 pr-20 font-mono text-[13px] leading-relaxed text-foreground">{text}</pre>
    </div>
  );
};

export const Markdown: React.FC<{ children: string }> = ({ children }) => (
  <div className="prose prose-sm dark:prose-invert max-w-none prose-headings:mt-5 prose-headings:mb-2 prose-table:text-[13px] prose-th:align-top prose-td:align-top prose-a:text-primary prose-blockquote:font-normal [&_blockquote_p]:before:content-none [&_blockquote_p]:after:content-none">
    <ReactMarkdown
      remarkPlugins={[remarkGfm]}
      components={{
        pre: ({ children: c }) => <PromptBlock>{c}</PromptBlock>,
        a: ({ href, children: c }) => <a href={href} target="_blank" rel="noreferrer noopener">{c}</a>,
        table: ({ children: c }) => <div className="overflow-x-auto"><table>{c}</table></div>,
      }}
    >
      {children}
    </ReactMarkdown>
  </div>
);
