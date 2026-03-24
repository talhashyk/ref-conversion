/**
 * JSON Schema for Gemini structured output (REST: generationConfig.responseJsonSchema).
 * Field names map to NLM-style ref XML in refJsonToXml.js.
 */
export const GEMINI_REFERENCES_RESPONSE_JSON_SCHEMA = {
  type: 'object',
  properties: {
    references: {
      type: 'array',
      description:
        'One object per reference, in the same order as the user list. label must match the given reference number.',
      items: {
        type: 'object',
        properties: {
          label: { type: 'integer', description: '1-based reference index from the prompt (must match Reference #N).' },
          citationType: {
            type: 'string',
            enum: ['journal', 'book', 'confproc', 'web', 'thesis', 'patent'],
          },
          authors: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                surname: { type: 'string' },
                givenNames: { type: 'string', description: 'Initials with periods, e.g. Y. or Y.Z.' },
              },
              required: ['surname'],
            },
          },
          articleTitle: { type: 'string' },
          chapterTitle: {
            type: 'string',
            description: 'For book chapters: title before “In:”. Maps to <chapter-title>.',
          },
          source: { type: 'string' },
          year: { type: 'string' },
          volume: { type: 'string' },
          issue: { type: 'string' },
          fpage: { type: 'string' },
          lpage: { type: 'string' },
          doi: { type: 'string', description: 'Raw DOI only, e.g. 10.1016/j.carbon.2023.118121' },
          pmid: { type: 'string' },
          publisherLoc: { type: 'string' },
          publisherName: { type: 'string' },
          patent: { type: 'string', description: 'e.g. C.N. Patent CN116255247 A' },
          webUrl: { type: 'string' },
          confComment: {
            type: 'string',
            description: 'Conference location, year, pages line for confproc <comment>',
          },
        },
        required: ['label', 'citationType'],
      },
    },
  },
  required: ['references'],
};
