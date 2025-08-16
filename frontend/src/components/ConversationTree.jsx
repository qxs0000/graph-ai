import React, { useEffect, useState, useCallback } from 'react';
import ReactFlow, {
    Background,
    Controls,
    useNodesState,
    useEdgesState,
    Handle,
    Position,
    addEdge,
    useReactFlow,
} from 'reactflow';
import 'reactflow/dist/style.css';
import { addMessage, addParent, removeParent, getParents, requestAIReply, deleteNode, updateMessage } from '../api/conversationApi';
import styles from './ConversationTree.module.css';

// Markdown & LaTeX
import ReactMarkdown from 'react-markdown';
import remarkMath from 'remark-math';
import rehypeKatex from 'rehype-katex';
import 'katex/dist/katex.min.css';

// --- 코드 블록 컴포넌트 ---
const CodeBlock = ({ node, children, ...props }) => {
    const [isCopied, setIsCopied] = useState(false);

    const codeElement = React.Children.only(children);
    const codeText = codeElement.props.children;
    const languageMatch = /language-(\w+)/.exec(codeElement.props.className || '');
    const language = languageMatch ? languageMatch[1] : 'code';

    const handleCopy = async () => {
        if (!codeText) return;
        try {
            await navigator.clipboard.writeText(String(codeText).replace(/\n$/, ''));
            setIsCopied(true);
            setTimeout(() => setIsCopied(false), 2000);
        } catch (err) {
            console.error('코드 복사 실패:', err);
            alert('코드를 복사하는데 실패했습니다.');
        }
    };

    return (
        <div className={styles.codeBlockWrapper}>
            <div className={styles.codeBlockHeader}>
                <span className={styles.codeLanguage}>{language}</span>
                <button onClick={handleCopy} className={styles.copyButton}>
                    {isCopied ? '✅ 복사됨!' : '📋 복사'}
                </button>
            </div>
            <pre {...props}>{children}</pre>
        </div>
    );
};

// --- 커스텀 노드 ---
const CustomNode = ({ data }) => {
    const nodeClass = `${styles.customNode} ${data.role === 'user' ? styles.userNode : styles.assistantNode}`;
    const modelName = data.model || data.raw?.model || '';
    const isAssistant = data.role !== 'user';
    return (
        <div className={nodeClass}>
            <Handle type="target" position={Position.Top} style={{ background: '#a0aec0', width: 10, height: 10, zIndex: 1 }} />
            {isAssistant && (
                modelName
                    ? <div className={styles.modelLabel}>{modelName} 답변</div>
                    : <div className={styles.modelLabelEmpty}>모델 기록 없음</div>
            )}
            <div className={styles.markdownContent}>
                <ReactMarkdown
                    remarkPlugins={[remarkMath]}
                    rehypePlugins={[rehypeKatex]}
                    components={{ pre: CodeBlock }}
                >
                    {String(data.label || '')}
                </ReactMarkdown>
            </div>
            <Handle type="source" position={Position.Bottom} style={{ background: '#a0aec0', width: 10, height: 10, zIndex: 1 }} />
        </div>
    );
};

const nodeTypes = {
    custom: CustomNode,
};

// --- 유틸리티 함수: 데이터 변환 ---
function toFlowNodesAndEdges(nodesData, nodePositions) {
    const flowNodes = nodesData.map((node) => {
        let position = nodePositions[node.node_id];
        if (!position) {
            const parentId = node.parent_ids && node.parent_ids.length > 0 ? node.parent_ids[0] : null;
            if (parentId && nodePositions[parentId]) {
                position = {
                    x: nodePositions[parentId].x,
                    y: nodePositions[parentId].y + 180
                };
            } else {
                position = { x: 100, y: 100 };
            }
        }
        return {
            id: String(node.node_id),
            data: { label: node.content, role: node.role, raw: node },
            position,
            type: 'custom',
        };
    });

    const edges = [];
    nodesData.forEach((node) => {
        if (node.parent_ids && Array.isArray(node.parent_ids)) {
            node.parent_ids.forEach(parentId => {
                if (parentId) {
                    edges.push({
                        id: `${parentId}->${node.node_id}`,
                        source: String(parentId),
                        target: String(node.node_id),
                        type: 'bezier',
                        animated: true,
                    });
                }
            });
        }
    });
    return { flowNodes, edges };
}

// --- 자동 정렬 함수 ---
function autoLayout(nodesData, flowNodes) {
    if (!nodesData || nodesData.length === 0) return {};

    const childrenMap = new Map();
    const parentMap = new Map();
    const flowNodeMap = new Map(flowNodes.map(n => [n.id, n]));

    nodesData.forEach(node => {
        const nodeId = node.node_id;
        childrenMap.set(nodeId, []);
        if (node.parent_ids) {
            parentMap.set(nodeId, node.parent_ids);
        }
    });

    nodesData.forEach(node => {
        if (node.parent_ids) {
            node.parent_ids.forEach(parentId => {
                if (childrenMap.has(parentId)) {
                    childrenMap.get(parentId).push(node.node_id);
                }
            });
        }
    });

    const rootIds = nodesData
        .filter(n => !n.parent_ids || n.parent_ids.length === 0)
        .map(n => n.node_id);

    if (rootIds.length === 0 && nodesData.length > 0) {
        rootIds.push(nodesData[0].node_id);
    }
    
    const config = { horizontalSpacing: 50, verticalSpacing: 100 };
    const subtreeMeta = new Map();
    const nodePositions = {};

    const getNodeDimension = (nodeId, dimension) => {
        const flowNode = flowNodeMap.get(String(nodeId));
        return flowNode?.[dimension] || (dimension === 'width' ? 250 : 120);
    };

    function calculateMeta(nodeId) {
        if (subtreeMeta.has(nodeId)) return;
        const children = childrenMap.get(nodeId) || [];
        children.forEach(calculateMeta);

        const nodeWidth = getNodeDimension(nodeId, 'width');
        const nodeHeight = getNodeDimension(nodeId, 'height');
        let childrenTotalWidth = 0;
        let maxChildSubtreeHeight = 0;

        if (children.length > 0) {
            children.forEach(childId => {
                const childMeta = subtreeMeta.get(childId) || { width: getNodeDimension(childId, 'width'), height: getNodeDimension(childId, 'height') };
                childrenTotalWidth += childMeta.width;
                if (childMeta.height > maxChildSubtreeHeight) {
                    maxChildSubtreeHeight = childMeta.height;
                }
            });
            childrenTotalWidth += (children.length - 1) * config.horizontalSpacing;
        }

        subtreeMeta.set(nodeId, {
            width: Math.max(nodeWidth, childrenTotalWidth),
            height: nodeHeight + (maxChildSubtreeHeight > 0 ? config.verticalSpacing + maxChildSubtreeHeight : 0)
        });
    }

    function assignPositions(nodeId, x, y) {
        const nodeWidth = getNodeDimension(nodeId, 'width');
        const nodeHeight = getNodeDimension(nodeId, 'height');
        nodePositions[nodeId] = { x: x - nodeWidth / 2, y };

        const children = childrenMap.get(nodeId) || [];
        if (children.length === 0) return;

        const totalWidth = subtreeMeta.get(nodeId).width;
        let currentX = x - totalWidth / 2;
        const childY = y + nodeHeight + config.verticalSpacing;

        for (const childId of children) {
            const childMeta = subtreeMeta.get(childId);
            const childX = currentX + childMeta.width / 2;
            assignPositions(childId, childX, childY);
            currentX += childMeta.width + config.horizontalSpacing;
        }
    }

    rootIds.forEach(calculateMeta);

    let forestXOffset = 0;
    rootIds.forEach(rootId => {
        const rootMeta = subtreeMeta.get(rootId);
        if (rootMeta) {
            assignPositions(rootId, forestXOffset + rootMeta.width / 2, 100);
            forestXOffset += rootMeta.width + config.horizontalSpacing * 2;
        }
    });

    function applyBarycenterMethod() {
        nodesData.forEach(node => {
            const parents = parentMap.get(node.node_id) || [];
            if (parents.length > 1) {
                const parentPositions = parents.map(pid => nodePositions[pid]).filter(Boolean);
                if (parentPositions.length > 1) {
                    const sumX = parentPositions.reduce((sum, pos, i) => sum + pos.x + getNodeDimension(parents[i], 'width') / 2, 0);
                    const avgX = sumX / parentPositions.length;
                    const maxY = Math.max(...parentPositions.map(pos => pos.y));
                    const parentHeight = getNodeDimension(parents[0], 'height');
                    nodePositions[node.node_id] = {
                        x: avgX - getNodeDimension(node.node_id, 'width') / 2,
                        y: maxY + parentHeight + config.verticalSpacing
                    };
                }
            }
        });
    }
    applyBarycenterMethod();

    if (rootIds.length > 0 && nodePositions[rootIds[0]]) {
        const rootNodeX = nodePositions[rootIds[0]].x + getNodeDimension(rootIds[0], 'width')/2;
        const globalOffsetX = -rootNodeX;
        for (const nodeId in nodePositions) {
            if(nodePositions[nodeId]) {
               nodePositions[nodeId].x += globalOffsetX;
            }
        }
    }
    
    nodesData.forEach(node => {
        if(!nodePositions[node.node_id]) {
            nodePositions[node.node_id] = {x: 0, y: 0};
        }
    });

    return nodePositions;
}


// --- 메인 컴포넌트 ---
const ConversationTree = ({ nodes: initialNodesData, treeId, onTreeUpdate, nodePositions, setNodePositions, openaiApiKey, anthropicApiKey, googleApiKey, model }) => {
    const [nodes, setNodes, onNodesChange] = useNodesState([]);
    const [edges, setEdges, onEdgesChange] = useEdgesState([]);
    const { fitView } = useReactFlow();

    const [selectedNode, setSelectedNode] = useState(null);
    const [parentInfo, setParentInfo] = useState('');
    const [newMessage, setNewMessage] = useState('');
    const [isAiLoading, setIsAiLoading] = useState(false);
    const [selectedEdge, setSelectedEdge] = useState(null);
    const [modalContent, setModalContent] = useState(null);
    const [contextMenu, setContextMenu] = useState(null);
    const [selectedModel, setSelectedModel] = useState('gpt-4o');
    const [editNodeId, setEditNodeId] = useState(null);
    const [editValue, setEditValue] = useState('');
    const [isAnimatingLayout, setIsAnimatingLayout] = useState(false);

    useEffect(() => {
        const { flowNodes, edges: initialEdges } = toFlowNodesAndEdges(initialNodesData, nodePositions);
        setNodes(flowNodes);
        setEdges(initialEdges);
    }, [initialNodesData, nodePositions, setNodes, setEdges]);

    const onNodeDragStop = useCallback((_, node) => {
        setNodePositions(prev => ({ ...prev, [node.id]: node.position }));
    }, [setNodePositions]);

    const onConnect = useCallback(async (params) => {
        const edgeExists = edges.some(e => (e.source === params.source && e.target === params.target) || (e.source === params.target && e.target === params.source));
        if (edgeExists) return;

        const getDescendants = (nodeId, allEdges) => {
            let children = allEdges.filter(e => e.source === nodeId).map(e => e.target);
            let descendants = [...children];
            children.forEach(childId => {
                descendants = [...descendants, ...getDescendants(childId, allEdges)];
            });
            return descendants;
        };
        if (getDescendants(params.target, edges).includes(params.source)) {
            alert("순환 참조는 만들 수 없습니다.");
            return;
        }

        setEdges((eds) => addEdge({ ...params, type: 'bezier', animated: true }, eds));
        await addParent(treeId, params.target, params.source);
        if (onTreeUpdate) await onTreeUpdate();
    }, [edges, treeId, onTreeUpdate, setEdges]);

    const handleNodeClick = useCallback(async (_, node) => {
        setSelectedNode(node);
        const parents = await getParents(treeId, node.id);
        if (parents && parents.length > 0) {
            const parentNames = parents.map(p => `"${String(p.content || '').substring(0, 15)}..."`).join(', ');
            setParentInfo(`이전 노드: ${parentNames}`);
        } else {
            setParentInfo('최상위 노드');
        }
    }, [treeId]);

    const onNodeContextMenu = useCallback((event, node) => {
        event.preventDefault();
        setContextMenu({ nodeId: node.id, x: event.clientX, y: event.clientY, paneX: event.paneX, paneY: event.paneY, value: '' });
    }, []);

    const closeModal = () => {
        setSelectedNode(null);
        setNewMessage('');
        setParentInfo('');
    };
    
    const handleRequestAiReply = async () => {
        if (!treeId || !selectedNode) return;
        setIsAiLoading(true);
        let parentForNewNode = selectedNode.id;

        try {
            if (newMessage.trim()) {
                const userNodeId = await addMessage(treeId, [selectedNode.id], 'user', newMessage.trim(), selectedModel);
                const parentNode = nodes.find(n => n.id === selectedNode.id);
                const parentPos = parentNode?.position || { x: 100, y: 100 };
                const parentWidth = parentNode?.width || 250;
                const defaultChildWidth = 250;
                const newX = parentPos.x + (parentWidth / 2) - (defaultChildWidth / 2);
                setNodePositions(prev => ({ ...prev, [userNodeId]: { x: newX, y: parentPos.y + 180 } }));
                await onTreeUpdate();
                parentForNewNode = userNodeId;
            }

            await requestAIReply(treeId, parentForNewNode, openaiApiKey, model, anthropicApiKey, googleApiKey);
            await onTreeUpdate();
            setNewMessage('');
        } catch (error) {
            console.error("AI reply error:", error);
            alert(error.message || "AI 응답 생성에 실패했습니다.");
        } finally {
            setIsAiLoading(false);
        }
    };

    const handleKeyDown = useCallback(async (e) => {
        if ((e.key === 'Delete' || e.key === 'Backspace') && selectedEdge) {
            await removeParent(treeId, selectedEdge.target, selectedEdge.source);
            setEdges((eds) => eds.filter((e) => e.id !== selectedEdge.id));
            setSelectedEdge(null);
            if (onTreeUpdate) await onTreeUpdate();
        }
    }, [selectedEdge, treeId, onTreeUpdate, setEdges]);

    const handlePaneContextMenu = useCallback((event) => {
        event.preventDefault();
        setContextMenu({ nodeId: null, x: event.clientX, y: event.clientY, paneX: event.paneX, paneY: event.paneY, value: '' });
    }, []);

    const handleContextInputChange = (e) => {
        setContextMenu(prev => ({ ...prev, value: e.target.value }));
    };

    const handleAddNodeFromContext = async () => {
        if (!treeId || !contextMenu?.value.trim()) return;
        const parentIds = contextMenu.nodeId ? [contextMenu.nodeId] : [];
        const newNodeId = await addMessage(treeId, parentIds, 'user', contextMenu.value.trim(), selectedModel);

        let newPos;
        if (contextMenu.nodeId) {
            const parentNode = nodes.find(n => n.id === contextMenu.nodeId);
            const parentPos = parentNode?.position || { x: 100, y: 100 };
            const parentWidth = parentNode?.width || 250;
            const defaultChildWidth = 250;
            newPos = { x: parentPos.x + (parentWidth / 2) - (defaultChildWidth / 2), y: parentPos.y + 180 };
        } else {
            newPos = { x: contextMenu.paneX, y: contextMenu.paneY };
        }
        setNodePositions(prev => ({ ...prev, [newNodeId]: newPos }));
        await onTreeUpdate();
        setContextMenu(null);
    };

    const handleRequestAiFromContext = async () => {
        if (!treeId || !contextMenu?.nodeId) return;
        const parentNodeId = contextMenu.nodeId;
        
        const value = contextMenu.value.trim();
        setContextMenu(null); 

        setIsAiLoading(true);
        try {
            const targetNodeId = value
                ? await addMessage(treeId, [parentNodeId], 'user', value, selectedModel)
                : parentNodeId;

            if (value) await onTreeUpdate();

            await requestAIReply(treeId, targetNodeId, openaiApiKey, model, anthropicApiKey, googleApiKey);
            if (onTreeUpdate) await onTreeUpdate(); 

        } catch (error) {
            console.error("AI reply error from context:", error);
            alert(error.message || "AI 응답 생성에 실패했습니다.");
        } finally {
            setIsAiLoading(false);
        }
    };

    const handleSaveEditNode = async () => {
        if (!treeId || !editNodeId) return;
        try {
            await updateMessage(treeId, editNodeId, editValue);
            if (onTreeUpdate) await onTreeUpdate();
            setEditNodeId(null);
            setEditValue('');
            setContextMenu(null);
        } catch (e) {
            alert('노드 수정 실패: ' + (e?.message || e));
        }
    };

    const handleDeleteNode = useCallback(async (nodeId) => {
        if (!treeId || !nodeId) return;
        try {
            await deleteNode(treeId, nodeId);
            if (onTreeUpdate) await onTreeUpdate();
            setContextMenu(null);
            setSelectedNode(null);
        } catch (e) {
            alert('노드 삭제 실패: ' + (e?.message || e));
        }
    }, [treeId, onTreeUpdate]);

    const handleCopyNodeContent = () => {
        const node = nodes.find(n => n.id === contextMenu.nodeId);
        if (node) {
            navigator.clipboard.writeText(String(node.data.label || ''))
            .then(() => alert('노드 내용이 복사되었습니다!'))
            .catch(() => alert('복사에 실패했습니다.'));
        }
        setContextMenu(null);
    };
    

    const handleAutoLayout = () => {
        try {
            const newPositions = autoLayout(initialNodesData, nodes);

            if (Object.keys(newPositions).length > 0) {
                // 1. 먼저 애니메이션을 활성화하는 클래스를 적용합니다.
                setIsAnimatingLayout(true);

                // 2. 중요: React가 클래스 변경을 DOM에 반영할 시간을 주기 위해 setTimeout으로 분리합니다.
                setTimeout(() => {
                    // 3. 이제 노드의 새 위치를 설정합니다.
                    // 이 시점에는 클래스가 적용되어 있으므로 transform 변경 시 애니메이션이 발생합니다.
                    setNodePositions(newPositions);

                    // 뷰포트 조정
                    fitView({ padding: 0.1, duration: 500 });

                    // 4. 전체 애니메이션 시간이 끝난 후, 다시 클래스를 제거합니다.
                    setTimeout(() => {
                        setIsAnimatingLayout(false);
                    }, 500); // CSS transition 시간과 동일하게 설정

                }, 0); // 0초 지연으로도 충분히 렌더링 사이클을 분리할 수 있습니다.
            }
        } catch (error) {
            console.error('자동 정렬 중 오류 발생:', error);
            alert('그래프 정렬 중 오류가 발생했습니다.');
            // 에러 발생 시에도 확실하게 비활성화
            setIsAnimatingLayout(false);
        }
    };

    return (
        <div className={`${styles.treeContainer} ${isAnimatingLayout ? styles.layoutAnimation : ''}`} tabIndex={0} onKeyDown={handleKeyDown}>
            <button
                style={{ position: 'absolute', top: 20, right: 20, zIndex: 10, padding: '8px 18px', fontSize: 16, background: '#2563eb', color: '#fff', border: 'none', borderRadius: 6, cursor: 'pointer', boxShadow: '0 2px 8px rgba(0,0,0,0.08)' }}
                onClick={handleAutoLayout}
            >
                그래프 정렬
            </button>
            <ReactFlow
                nodes={nodes}
                edges={edges}
                onNodesChange={onNodesChange}
                onEdgesChange={onEdgesChange}
                onConnect={onConnect}
                onNodeClick={handleNodeClick}
                onNodeDoubleClick={(_, node) => setModalContent(node.data.raw)}
                onEdgeClick={(_, edge) => setSelectedEdge(edge)}
                onNodeDragStop={onNodeDragStop}
                onPaneClick={() => { setSelectedEdge(null); setContextMenu(null); }}
                onPaneContextMenu={handlePaneContextMenu}
                onNodeContextMenu={onNodeContextMenu}
                nodeTypes={nodeTypes}
                fitView
            >
                <Background />
                <Controls />
            </ReactFlow>

            {selectedNode && (
                <div className={styles.inputBarWrapper}>
                    {parentInfo && <div className={styles.parentNodeInfo}>{parentInfo}</div>}
                    <div className={styles.modal} style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
                        <select value={selectedModel} onChange={e => setSelectedModel(e.target.value)} style={{ fontSize: 16, minWidth: 140, height: 40 }}>
                            <option value="gpt-4o-mini">gpt-4o-mini (OpenAI)</option>
                            <option value="gpt-4o">gpt-4o (OpenAI)</option>
                            <option value="claude-3-opus-20240229">Claude 3 Opus (Anthropic)</option>
                            <option value="claude-3-sonnet-20240229">Claude 3 Sonnet (Anthropic)</option>
                            <option value="gemini-1.5-pro-latest">Gemini 1.5 Pro (Google)</option>
                            <option value="gemini-1.5-flash-latest">Gemini 1.5 Flash (Google)</option>
                        </select>
                        <textarea
                            className={styles.modalInput}
                            value={newMessage}
                            onChange={(e) => setNewMessage(e.target.value)}
                            placeholder={`'${String(selectedNode.data.label || '').substring(0, 20)}...'에 이어 응답...`}
                            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); handleRequestAiReply(); }}}
                            style={{ height: 40, fontSize: 16, minWidth: 400 }}
                        />
                        <div className={styles.modalButtonRow}>
                            <button onClick={handleRequestAiReply} disabled={isAiLoading} className={styles.primaryButton} title="AI 응답 요청">
                                {isAiLoading ? '⌛' : '✨'}
                            </button>
                        </div>
                        <button onClick={closeModal} style={{ position: 'absolute', top: -15, right: -15, background: '#aaa', borderRadius: '50%', width: 24, height: 24 }}>X</button>
                    </div>
                </div>
            )}

            {modalContent && (
                <div style={{ position: 'fixed', top: 0, left: 0, width: '100vw', height: '100vh', background: 'rgba(0,0,0,0.6)', zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <div style={{ background: '#fff', borderRadius: 16, maxWidth: 800, width: '90vw', maxHeight: '92vh', padding: 40, overflowY: 'auto', boxShadow: '0 8px 32px rgba(0,0,0,0.18)' }}>
                        <button onClick={() => setModalContent(null)} style={{ position: 'absolute', top: 24, right: 32, fontSize: 22, background: 'none', border: 'none', cursor: 'pointer' }}>✕</button>
                        {(() => {
                            if (!modalContent) return null;
                            const parentIds = modalContent.parent_ids || (modalContent.parent_id ? [modalContent.parent_id] : []);
                            const parentNode = nodes.find(n => parentIds.includes(n.id) && n.data.role === 'user');
                            const question = parentNode ? parentNode.data.label : '';
                            return question ? <div className={styles.questionLabel}><b>질문:</b> {String(question || '')}</div> : null;
                        })()}
                        <ReactMarkdown remarkPlugins={[remarkMath]} rehypePlugins={[rehypeKatex]} children={String(modalContent.content || '')} className={styles.markdownContent} components={{ pre: CodeBlock }} />
                    </div>
                </div>
            )}

            {contextMenu && (
                <div className={styles.contextMenu} style={{ top: contextMenu.y, left: contextMenu.x }} onClick={(e) => e.stopPropagation()}>
                    {contextMenu.nodeId ? (
                        (() => {
                            const node = nodes.find(n => n.id === contextMenu.nodeId);
                            const isUserNode = node && (node.data.role === 'user');
                            if (editNodeId === contextMenu.nodeId) {
                                return (
                                    <>
                                        <h3 className={styles.contextMenuTitle}>노드 수정</h3>
                                        <textarea className={styles.contextMenuInput} value={editValue} onChange={e => setEditValue(e.target.value)} rows={4} style={{ width: 220, marginBottom: 8 }} />
                                        <div className={styles.contextMenuButtonRow}>
                                            <button onClick={handleSaveEditNode} className={styles.contextMenuPrimaryButton} disabled={!editValue.trim()}>저장</button>
                                            <button onClick={() => { setEditNodeId(null); setEditValue(''); }} className={styles.contextMenuSecondaryButton}>취소</button>
                                        </div>
                                    </>
                                );
                            }
                            return (
                                <>
                                    <h3 className={styles.contextMenuTitle}>노드 작업</h3>
                                    <p className={styles.contextMenuSubtitle}>선택된 노드에 대한 작업을 수행합니다.</p>
                                    <button onClick={isUserNode ? () => handleRequestAiFromContext() : undefined} className={styles.contextMenuButton} disabled={!isUserNode || isAiLoading} style={{ color: isUserNode ? '#2563eb' : '#aaa' }}>
                                        <span role="img" aria-label="ai">✨</span> AI 답변 생성
                                    </button>
                                    <button onClick={handleCopyNodeContent} className={styles.contextMenuButton} style={{ color: '#2563eb' }}><span role="img" aria-label="copy">📋</span> 노드 내용 복사</button>
                                    <button onClick={() => { setEditNodeId(contextMenu.nodeId); setEditValue(node.data.label); }} className={styles.contextMenuButton} style={{ color: '#374151' }}><span role="img" aria-label="edit">✏️</span> 노드 수정</button>
                                    <button onClick={() => handleDeleteNode(contextMenu.nodeId)} className={styles.contextMenuButton} style={{ color: 'red' }}><span role="img" aria-label="delete">🗑️</span> 노드 삭제</button>
                                    <button onClick={() => setContextMenu(null)} className={styles.contextMenuCloseButton}>닫기</button>
                                </>
                            );
                        })()
                    ) : (
                        <>
                            <h3 className={styles.contextMenuTitle}>새 노드 추가</h3>
                            <textarea autoFocus className={styles.contextMenuInput} value={contextMenu.value} onChange={handleContextInputChange} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); handleAddNodeFromContext(); } }} placeholder="독립된 노드 내용 입력" rows={3} />
                            <div className={styles.contextMenuButtonRow}>
                                <button onClick={() => setContextMenu(null)} className={styles.contextMenuSecondaryButton}>취소</button>
                                <button onClick={handleAddNodeFromContext} disabled={!contextMenu.value.trim()} className={styles.contextMenuPrimaryButton}>추가</button>
                            </div>
                        </>
                    )}
                </div>
            )}
        </div>
    );
};

export default ConversationTree;