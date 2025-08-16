import React, { useState, useCallback, useRef, useEffect } from 'react';
import { ReactFlowProvider } from 'reactflow'; // Provider 임포트
import { getConversation, createConversation, requestAIReply } from './api/conversationApi';
import ConversationTree from './components/ConversationTree';
import './App.css';

const ThemeToggleButton = ({ theme, toggleTheme }) => {
  return (
    <button onClick={toggleTheme} className="theme-toggle-button">
      {theme === 'light' ? '🌙' : '☀️'}
    </button>
  );
};

const AppHeader = ({ onNewTree, onSettingsClick, treeId, theme, toggleTheme }) => (
    <header className="app-header">
        <h1 className="app-title">Graph AI</h1>
        <div className="header-actions">
            <ThemeToggleButton theme={theme} toggleTheme={toggleTheme} />
            <button onClick={onSettingsClick}>
                <span role="img" aria-label="settings">⚙️</span> 설정
            </button>
            {treeId && <button onClick={onNewTree} className="new-tree-button">새 그래프 만들기</button>}
        </div>
    </header>
);

const SettingsPopover = ({ apiKey, onApiKeyChange, anthropicApiKey, onAnthropicApiKeyChange, googleApiKey, onGoogleApiKeyChange, onClose, anchorEl }) => {
    if (!anchorEl) return null;
    const rect = anchorEl.getBoundingClientRect();
    return (
        <div className="popover-overlay" onClick={onClose}>
            <div className="settings-popover" style={{ top: rect.bottom + 10, right: window.innerWidth - rect.right - rect.width }} onClick={(e) => e.stopPropagation()}>
                <div className="popover-section">
                    <label htmlFor="apiKey">OpenAI API Key</label>
                    <input id="apiKey" type="password" value={apiKey} onChange={onApiKeyChange} placeholder="sk-..." />
                </div>
                <div className="popover-section">
                    <label htmlFor="anthropicApiKey">Anthropic API Key</label>
                    <input id="anthropicApiKey" type="password" value={anthropicApiKey} onChange={onAnthropicApiKeyChange} placeholder="anthropic-key..." />
                </div>
                <div className="popover-section">
                    <label htmlFor="googleApiKey">Google API Key</label>
                    <input id="googleApiKey" type="password" value={googleApiKey} onChange={onGoogleApiKeyChange} placeholder="google-key..." />
                </div>
            </div>
        </div>
    );
};

const WelcomeScreen = ({ onStart, rootContent, onRootContentChange, model, onModelChange, disabled }) => (
    <div className="welcome-container">
        <div className="welcome-box" style={{ minWidth: 900, maxWidth: 900, minHeight: 240, padding: '48px 48px 40px 48px', margin: '0 auto', boxSizing: 'border-box', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center' }}>
            <h2>AI 대화, 새로운 방식으로</h2>
            <p>첫 메시지를 입력하여 상호작용 가능한 대화 그래프를 만들어보세요.</p>
            <div className="start-form" style={{ display: 'flex', alignItems: 'center', gap: 16, marginTop: 32, justifyContent: 'center', minWidth: 700, maxWidth: 900 }}>
                <select value={model} onChange={onModelChange} style={{ fontSize: 16, minWidth: 140, height: 40 }}>
                    <option value="gpt-4o-mini">gpt-4o-mini (OpenAI)</option>
                    <option value="gpt-4o">gpt-4o (OpenAI)</option>
                    <option value="claude-3-opus-20240229">Claude 3 Opus (Anthropic)</option>
                    <option value="claude-3-sonnet-20240229">Claude 3 Sonnet (Anthropic)</option>
                    <option value="gemini-1.5-pro-latest">Gemini 1.5 Pro (Google)</option>
                    <option value="gemini-1.5-flash-latest">Gemini 1.5 Flash (Google)</option>
                </select>
                <input type="text" value={rootContent} onChange={onRootContentChange} placeholder="예: 'React의 장점에 대해 알려줘'" style={{ flex: 1, minWidth: 360, height: 20, fontSize: 16 }} />
                <button onClick={onStart} disabled={disabled} style={{ height: 40, fontSize: 16, minWidth: 110 }}>그래프 생성</button>
            </div>
        </div>
    </div>
);


// --- 메인 App 컴포넌트 ---
function App() {
  const [treeId, setTreeId] = useState('');
  const [nodes, setNodes] = useState([]);
  const [nodePositions, setNodePositions] = useState({});
  const [rootContent, setRootContent] = useState('');
  const [openaiApiKey, setOpenaiApiKey] = useState('');
  const [anthropicApiKey, setAnthropicApiKey] = useState('');
  const [googleApiKey, setGoogleApiKey] = useState('');
  const [model, setModel] = useState('gpt-4o');
  const [loading, setLoading] = useState(false);
  const [settingsAnchorEl, setSettingsAnchorEl] = useState(null);
  const [theme, setTheme] = useState('light');

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
  }, [theme]);

  const toggleTheme = () => {
    setTheme(prevTheme => (prevTheme === 'light' ? 'dark' : 'light'));
  };

  const handleCreateGraph = async () => {
    if (!rootContent.trim() || !openaiApiKey.trim()) {
      alert('시작 메시지와 OpenAI API 키를 모두 입력해주세요.');
      return;
    }
    setLoading(true);
    try {
      const id = await createConversation(rootContent, 'user');
      const initialNodes = await getConversation(id);
      const rootNode = initialNodes[0];
      const aiNode = await requestAIReply(id, rootNode.node_id, openaiApiKey, model, anthropicApiKey, googleApiKey);
      const updatedNodes = [...initialNodes, aiNode];

      const rootPosition = { x: 0, y: 100 };
      const newPositions = { 
        [rootNode.node_id]: rootPosition,
        [aiNode.node_id]: { x: 0, y: rootPosition.y + 200 }
      };
      
      setNodes(updatedNodes);
      setNodePositions(newPositions);
      setTreeId(id); 

    } catch (error) {
      console.error("Error creating graph:", error);
      alert('그래프 생성에 실패했습니다.');
    } finally {
      setLoading(false);
    }
  };
  
  const handleTreeUpdate = useCallback(async () => {
    if (!treeId) return;
    const updatedNodes = await getConversation(treeId);
    setNodes(updatedNodes);
  }, [treeId]);

  const handleNewGraph = () => {
    setTreeId('');
    setNodes([]);
    setNodePositions({});
    setRootContent('');
  }
  
  const handleSettingsClick = (event) => {
    setSettingsAnchorEl(settingsAnchorEl ? null : event.currentTarget);
  };
  
  const handleClosePopover = () => {
    setSettingsAnchorEl(null);
  }

  return (
    <div className="app-container">
      <AppHeader
        onNewTree={handleNewGraph}
        onSettingsClick={handleSettingsClick}
        treeId={treeId}
        theme={theme}
        toggleTheme={toggleTheme}
      />
      <SettingsPopover
        apiKey={openaiApiKey}
        onApiKeyChange={e => setOpenaiApiKey(e.target.value)}
        anthropicApiKey={anthropicApiKey}
        onAnthropicApiKeyChange={e => setAnthropicApiKey(e.target.value)}
        googleApiKey={googleApiKey}
        onGoogleApiKeyChange={e => setGoogleApiKey(e.target.value)}
        onClose={handleClosePopover}
        anchorEl={settingsAnchorEl}
      />
      
      <main className="main-content">
        {!treeId ? (
          <WelcomeScreen
            onStart={handleCreateGraph}
            rootContent={rootContent}
            onRootContentChange={e => setRootContent(e.target.value)}
            model={model}
            onModelChange={e => setModel(e.target.value)}
            disabled={loading || !rootContent.trim()}
          />
        ) : (
          <ReactFlowProvider> {/* Provider로 감싸기 */}
            <ConversationTree
              key={treeId}
              nodes={nodes}
              treeId={treeId}
              onTreeUpdate={handleTreeUpdate}
              nodePositions={nodePositions}
              setNodePositions={setNodePositions}
              openaiApiKey={openaiApiKey}
              anthropicApiKey={anthropicApiKey}
              googleApiKey={googleApiKey}
              model={model}
            />
          </ReactFlowProvider>
        )}
      </main>
    </div>
  );
}

export default App;