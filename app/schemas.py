from typing import List, Optional
from pydantic import BaseModel, Field
from uuid import UUID

class MessageNodeSchema(BaseModel):
    node_id: str
    parent_ids: List[str] = []
    role: str
    content: str
    children_ids: List[str] = []
    model: Optional[str] = None
    x: Optional[float] = None
    y: Optional[float] = None

    class Config:
        from_attributes = True

class MessageCreateSchema(BaseModel):
    parent_ids: List[str] = []
    role: str
    content: str
    model: Optional[str] = None
    x: Optional[float] = None
    y: Optional[float] = None

class ConversationTreeSchema(BaseModel):
    nodes: List[MessageNodeSchema]

    class Config:
        from_attributes = True

class ConversationCreateSchema(BaseModel):
    root_content: str
    root_role: str = "user" 