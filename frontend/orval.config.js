import { defineConfig } from 'orval';

export default defineConfig({
  petstore: {
    output: {
      mode: 'tags-split',
      target: 'src/expenseowl.ts',
      schemas: 'src/model',
      client: 'react-query',
      mock: false,
    },
    input: '../openapi.json',
  },
});