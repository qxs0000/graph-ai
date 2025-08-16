// src/api/conversationApi.js
import axios from 'axios';

const API_BASE = 'http://localhost:8000';

export async function createConversation(root_content, root_role = 'user') {
  const res = await axios.post(`${API_BASE}/conversation`, { root_content, root_role });
  return res.data.tree_id;
}

export const addMessage = async (treeId, parentIds, role, content, model, x, y) => {
  try {
    const response = await fetch(`${API_BASE}/message?tree_id=${treeId}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ parent_ids: parentIds, role, content, model, x, y }),
    });
    if (!response.ok) {
      const errorData = await response.json();
      throw new Error(errorData.detail || '메시지 추가 실패');
    }
    const data = await response.json();
    return data.node_id; // { node_id: ... } 객체 대신 ID 자체를 반환
  } catch (error) {
    console.error("addMessage error:", error);
    throw error;
  }
};

export async function addParent(tree_id, node_id, parent_id) {
  await axios.post(`${API_BASE}/add_parent?tree_id=${tree_id}&node_id=${node_id}&parent_id=${parent_id}`);
}

export async function removeParent(tree_id, node_id, parent_id) {
  await axios.post(`${API_BASE}/remove_parent?tree_id=${tree_id}&node_id=${node_id}&parent_id=${parent_id}`);
}

export async function getConversation(tree_id) {
  const res = await axios.get(`${API_BASE}/conversation/${tree_id}`);
  return res.data.nodes;
}

export async function getHistory(tree_id, node_id) {
  const res = await axios.get(`${API_BASE}/history/${tree_id}/${node_id}`);
  return res.data;
}

export async function getParents(tree_id, node_id) {
  const res = await axios.get(`${API_BASE}/parents/${tree_id}/${node_id}`);
  return res.data;
}

export const requestAIReply = async (treeId, nodeId, openaiApiKey, model, anthropicApiKey, googleApiKey) => {
  try {
    const response = await fetch(`${API_BASE}/request-ai-reply?tree_id=${treeId}&node_id=${nodeId}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        openai_api_key: openaiApiKey,
        anthropic_api_key: anthropicApiKey,
        google_api_key: googleApiKey,
        model
      }),
    });
    if (!response.ok) {
      const errorData = await response.json();
      throw new Error(errorData.detail || `AI 응답 요청 실패 (HTTP ${response.status})`);
    }
    const newNode = await response.json();
    return newNode; // 생성된 노드 객체 반환
  } catch (error) {
    console.error("requestAIReply error:", error);
    throw error;
  }
};

export async function updateMessage(treeId, nodeId, newContent, x, y) {
  const res = await axios.post(`${API_BASE}/update_message`, {
    tree_id: treeId,
    node_id: nodeId,
    new_content: newContent,
    x,
    y
  });
  return res.data;
}

export async function deleteNode(tree_id, node_id) {
  await axios.post(`${API_BASE}/delete_node`, {
    tree_id,
    node_id
  });
}