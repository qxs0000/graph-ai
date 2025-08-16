# models.py (수정 완료)

from typing import List, Optional
from uuid import uuid4, UUID
from pydantic import BaseModel, Field
from datetime import datetime, timezone

class MessageNode(BaseModel):
    node_id: UUID = Field(default_factory=uuid4)
    parent_ids: list[UUID] = Field(default_factory=list)
    children_ids: list[UUID] = Field(default_factory=list)
    role: str
    content: str
    model: Optional[str] = None
    x: Optional[float] = None
    y: Optional[float] = None
    # UTC 시간대를 명시하여 예상치 못한 시간대 오류를 방지합니다.
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))

class ConversationTree(BaseModel):
    nodes: dict[UUID, MessageNode] = Field(default_factory=dict)

    def add_node(self, node: MessageNode):
        """새로운 노드를 트리에 추가하고, 부모-자식 관계를 설정합니다."""
        if node.node_id in self.nodes:
            return

        self.nodes[node.node_id] = node

        # 이 노드의 부모들에게 이 노드를 자식으로 추가
        for parent_id in node.parent_ids:
            self.add_child_to_parent(parent_id, node.node_id)

    def add_child_to_parent(self, parent_id: UUID, child_id: UUID):
        """(Helper) 부모 노드의 children_ids에 자식 ID를 추가합니다."""
        parent_node = self.nodes.get(parent_id)
        if parent_node and child_id not in parent_node.children_ids:
            parent_node.children_ids.append(child_id)

    def add_parent_link(self, child_id: UUID, parent_id: UUID):
        """기존 노드(자식)에 새로운 부모를 연결합니다."""
        child_node = self.nodes.get(child_id)
        # 부모 노드가 존재하는지도 확인
        if child_node and parent_id in self.nodes:
            if parent_id not in child_node.parent_ids:
                child_node.parent_ids.append(parent_id)
            # 역방향 연결 (부모 -> 자식)도 설정
            self.add_child_to_parent(parent_id, child_id)

    def remove_parent_link(self, child_id: UUID, parent_id: UUID):
        """노드 간의 부모-자식 연결을 제거합니다."""
        child_node = self.nodes.get(child_id)
        parent_node = self.nodes.get(parent_id)

        if not child_node or not parent_node:
            return

        # 자식 노드에서 부모 ID 제거
        if parent_id in child_node.parent_ids:
            child_node.parent_ids.remove(parent_id)

        # 부모 노드에서 자식 ID 제거
        if child_id in parent_node.children_ids:
            parent_node.children_ids.remove(child_id)

    def delete_node(self, node_id: str):
        if node_id not in self.nodes:
            raise Exception("Node not found")
        node = self.nodes[node_id]
        for parent_id in list(node.parent_ids):
            if parent_id in self.nodes:
                self.nodes[parent_id].children_ids.remove(node_id)
        for child_id in list(node.children_ids):
            if child_id in self.nodes:
                self.nodes[child_id].parent_ids.remove(node_id)
        del self.nodes[node_id]