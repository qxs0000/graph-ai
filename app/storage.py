from typing import Dict
from app.models import ConversationTree

class InMemoryStorage:
    def __init__(self):
        self.trees: Dict[str, ConversationTree] = {}

    def add_tree(self, tree_id: str, tree: ConversationTree):
        self.trees[tree_id] = tree

    def get_tree(self, tree_id: str) -> ConversationTree:
        return self.trees[tree_id]

    def all_trees(self):
        return self.trees 