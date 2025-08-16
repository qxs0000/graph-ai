# services.py (최종 수정 완료)

from uuid import uuid4, UUID
from app.models import MessageNode, ConversationTree
from app.storage import InMemoryStorage

storage = InMemoryStorage()

def create_conversation(root_content: str, root_role: str = "user") -> str:
    tree_id = str(uuid4())
    tree = ConversationTree()
    root_node = MessageNode(role=root_role, content=root_content)
    tree.add_node(root_node)
    storage.add_tree(tree_id, tree)
    return tree_id

def add_message(tree_id: str, parent_ids: list[str], role: str, content: str, model: str = None, x: float = None, y: float = None) -> str:
    tree = storage.get_tree(tree_id)
    parent_uuids = [UUID(pid) for pid in parent_ids]
    node = MessageNode(parent_ids=parent_uuids, role=role, content=content, model=model, x=x, y=y)
    tree.add_node(node)
    return str(node.node_id)

def add_parent(tree_id: str, node_id: str, parent_id: str):
    tree = storage.get_tree(tree_id)
    node_uuid = UUID(node_id)
    parent_uuid = UUID(parent_id)
    tree.add_parent_link(child_id=node_uuid, parent_id=parent_uuid)

def remove_parent(tree_id: str, node_id: str, parent_id: str):
    tree = storage.get_tree(tree_id)
    node_uuid = UUID(node_id)
    parent_uuid = UUID(parent_id)
    tree.remove_parent_link(child_id=node_uuid, parent_id=parent_uuid)

def get_conversation(tree_id: str) -> ConversationTree:
    return storage.get_tree(tree_id)

def get_history_to_node(tree_id: str, node_id: str) -> list[MessageNode]:
    """
    주어진 노드에서부터 모든 부모 경로를 거슬러 올라가 중복 없는 전체 대화 기록을 재구성합니다.
    (수정) set에는 해시 가능한 node_id를 저장하여 TypeError를 해결합니다.
    """
    tree = storage.get_tree(tree_id)
    node_uuid = UUID(node_id)
    if node_uuid not in tree.nodes:
        return []

    # 객체 대신 ID를 저장할 set을 생성
    ancestor_node_ids = set()
    nodes_to_visit = [node_uuid]

    while nodes_to_visit:
        current_node_id = nodes_to_visit.pop()
        
        if current_node_id in ancestor_node_ids:
            continue

        node = tree.nodes.get(current_node_id)
        if not node:
            continue

        # set에 node 객체가 아닌 node_id를 추가
        ancestor_node_ids.add(current_node_id)
        
        if node.parent_ids:
            for parent_uuid in node.parent_ids:
                if parent_uuid not in ancestor_node_ids:
                    nodes_to_visit.append(parent_uuid)

    # 수집된 ID를 사용하여 실제 노드 객체의 리스트를 생성
    history_nodes = [tree.nodes[nid] for nid in ancestor_node_ids]
    
    # 생성 시간 순으로 정렬
    sorted_history = sorted(history_nodes, key=lambda n: n.created_at)
    
    return sorted_history

def update_message(tree_id: str, node_id: str, new_content: str, x: float = None, y: float = None):
    tree = storage.get_tree(tree_id)
    node_uuid = UUID(node_id)
    node = tree.nodes.get(node_uuid)
    if not node:
        raise Exception("Node not found")
    node.content = new_content
    if x is not None:
        node.x = x
    if y is not None:
        node.y = y

def delete_node(tree_id: str, node_id: str):
    tree = storage.get_tree(tree_id)
    if not tree:
        raise Exception("Tree not found")
    from uuid import UUID
    tree.delete_node(UUID(node_id))