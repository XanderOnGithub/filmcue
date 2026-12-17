import { defineConfig } from 'wxt';

export default defineConfig({
  manifest: {
    name: 'FilmCue',
    description: 'Counts product videos and estimates Amazon Influencer onsite earnings. Local only.',
    permissions: ['storage'],
  },
});
