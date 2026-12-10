import type OpenAI from 'openai'
import type { TokenUsage } from './pricing'

/**
 * One response's usage in our terms. OpenAI's input_tokens includes both cached reads and cache
 * writes, so those are taken out to leave plain input (as Claude reports it). Web searches come from
 * the response's billable count, or failing that the search calls in its output.
 */
export function fromOpenAiUsage(response: Pick<OpenAI.Responses.Response, 'output'> & Partial<Pick<OpenAI.Responses.Response, 'usage' | 'tool_usage'>>): TokenUsage {
  const u = response.usage
  const cacheRead = u?.input_tokens_details?.cached_tokens ?? 0
  const cacheWrite = u?.input_tokens_details?.cache_write_tokens ?? 0
  const searches = response.tool_usage?.web_search?.num_requests
    ?? response.output.filter(i => i.type === 'web_search_call' && i.action?.type === 'search').length
  return {
    inputTokens: Math.max(0, (u?.input_tokens ?? 0) - cacheRead - cacheWrite),
    outputTokens: u?.output_tokens ?? 0,
    cacheReadTokens: cacheRead,
    cacheWriteTokens: cacheWrite,
    webSearches: searches,
  }
}
