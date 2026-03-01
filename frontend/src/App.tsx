import { useState } from 'react';
import { Button, Card, Logo, ReadTheDocs } from './components';
import './App.css';
import React from 'react';

function App() {
  const [count, setCount] = useState(0);

  return (
    <>
      <h1 className="text-3xl font-bold mb-6">Vite + React</h1>
      <Card>
        <Button onClick={() => setCount((count) => count + 1)}>
          count is {count}
        </Button>
        <ReadTheDocs className="mt-4">
          Edit <code>src/App.tsx</code> and save to test HMR
        </ReadTheDocs>
      </Card>
      <ReadTheDocs className="mt-8">
        Click on the Vite and React logos to learn more
      </ReadTheDocs>
    </>
  );
}

export default App;