// Match the Vite flag used to build the client under test.
export const multilingual = process.env.VITE_PUBLIC_MULTILINGUAL === 'true';
export const publicLanguages = multilingual ? ['Română', 'English'] : ['Română'];
