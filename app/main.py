from fastapi import FastAPI, HTTPException, Request, Body
from fastapi.middleware.cors import CORSMiddleware
from uuid import UUID
from app.schemas import (
    ConversationCreateSchema, MessageCreateSchema, ConversationTreeSchema, MessageNodeSchema
)
from app.crud import (
    create_conversation, add_message, get_conversation, get_history_to_node, add_parent, remove_parent, delete_node
)
from app.models import MessageNode
import os
import openai
import anthropic
import google.generativeai as genai
from pydantic import BaseModel

app = FastAPI()

# CORS 미들웨어 추가
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

class UpdateMessageSchema(BaseModel):
    tree_id: str
    node_id: str
    new_content: str

class DeleteNodeSchema(BaseModel):
    tree_id: str
    node_id: str

@app.post("/conversation")
def create_conversation_api(payload: ConversationCreateSchema):
    tree_id = create_conversation(payload.root_content, payload.root_role)
    return {"tree_id": tree_id}

@app.post("/message")
def add_message_api(tree_id: str, payload: MessageCreateSchema):
    node_id = add_message(tree_id, payload.parent_ids, payload.role, payload.content, payload.model)
    return {"node_id": node_id}

@app.post("/add_parent")
def add_parent_api(tree_id: str, node_id: str, parent_id: str):
    add_parent(tree_id, node_id, parent_id)
    return {"result": "success"}

@app.post("/remove_parent")
def remove_parent_api(tree_id: str, node_id: str, parent_id: str):
    remove_parent(tree_id, node_id, parent_id)
    return {"result": "success"}

@app.get("/conversation/{tree_id}", response_model=ConversationTreeSchema)
def get_conversation_api(tree_id: str):
    tree = get_conversation(tree_id)
    nodes = [
        MessageNodeSchema(
            node_id=str(n.node_id),
            parent_ids=[str(pid) for pid in n.parent_ids],
            role=n.role,
            content=n.content,
            children_ids=[str(cid) for cid in n.children_ids],
            model=n.model
        ) for n in tree.nodes.values()
    ]
    return ConversationTreeSchema(nodes=nodes)

@app.get("/history/{tree_id}/{node_id}", response_model=list[MessageNodeSchema])
def get_history_api(tree_id: str, node_id: str):
    try:
        history = get_history_to_node(tree_id, node_id)
        return [
            MessageNodeSchema(
                node_id=str(n.node_id),
                parent_ids=[str(pid) for pid in n.parent_ids],
                role=n.role,
                content=n.content,
                children_ids=[str(cid) for cid in n.children_ids],
                model=n.model
            ) for n in history
        ]
    except Exception:
        raise HTTPException(status_code=404, detail="Node or tree not found")

@app.get("/parents/{tree_id}/{node_id}")
def get_parents_api(tree_id: str, node_id: str):
    tree = get_conversation(tree_id)
    node_uuid = UUID(node_id)
    node = tree.nodes.get(node_uuid)
    if not node:
        raise HTTPException(status_code=404, detail="Node not found")
    parent_nodes = [tree.nodes[pid] for pid in node.parent_ids if pid in tree.nodes]
    return [
        {
            "node_id": str(p.node_id),
            "role": p.role,
            "content": p.content,
            "parent_ids": [str(pid) for pid in p.parent_ids],
            "children_ids": [str(cid) for cid in p.children_ids],
        }
        for p in parent_nodes
    ]

@app.post("/request-ai-reply", response_model=MessageNodeSchema)
def request_ai_reply_api(
    tree_id: str,
    node_id: str,
    request: Request,
    openai_api_key: str = Body(default=None, embed=True),
    anthropic_api_key: str = Body(default=None, embed=True),
    google_api_key: str = Body(default=None, embed=True),
    model: str = Body(default="gpt-3.5-turbo", embed=True)
):
    """
    특정 노드까지의 히스토리를 바탕으로 AI 응답을 생성하고,
    새로운 어시스턴트 노드로 트리에 추가한 뒤, 생성된 노드 정보를 반환합니다.
    """
    try:
        history = get_history_to_node(tree_id, node_id)
        messages = [{"role": n.role, "content": n.content} for n in history]

        # OpenAI
        if model.startswith("gpt-"):
            api_key = openai_api_key or os.getenv("OPENAI_API_KEY")
            if not api_key:
                raise HTTPException(status_code=400, detail="OpenAI API key is missing.")
            client = openai.OpenAI(api_key=api_key)
            response = client.chat.completions.create(
                model=model,
                messages=messages
            )
            ai_message = response.choices[0].message.content

        # Anthropic Claude
        elif model.startswith("claude-"):
            api_key = anthropic_api_key or os.getenv("ANTHROPIC_API_KEY")
            if not api_key:
                raise HTTPException(status_code=400, detail="Anthropic API key is missing.")
            client = anthropic.Anthropic(api_key=api_key)
            # Claude는 system+user+assistant 역할이 다름에 주의
            response = client.messages.create(
                model=model,
                max_tokens=1024,
                messages=[{"role": m["role"], "content": m["content"]} for m in messages]
            )
            ai_message = response.content[0].text if hasattr(response, 'content') else response.completion

        # Google Gemini
        elif model.startswith("gemini-"):
            api_key = google_api_key or os.getenv("GOOGLE_API_KEY")
            if not api_key:
                raise HTTPException(status_code=400, detail="Google API key is missing.")
            genai.configure(api_key=api_key)
            model_obj = genai.GenerativeModel(model)
            chat = model_obj.start_chat(history=[])
            prompt = "\n".join([f"{m['role']}: {m['content']}" for m in messages])
            response = chat.send_message(prompt)
            ai_message = response.text

        else:
            raise HTTPException(status_code=400, detail="지원하지 않는 모델입니다.")

        # AI 응답을 새 노드로 추가
        new_node_id = add_message(tree_id, parent_ids=[node_id], role='assistant', content=ai_message, model=model)
        tree = get_conversation(tree_id)
        new_node = tree.nodes.get(UUID(new_node_id))
        if not new_node:
            raise HTTPException(status_code=500, detail="Failed to create or retrieve the new AI node.")

        return MessageNodeSchema(
            node_id=str(new_node.node_id),
            parent_ids=[str(pid) for pid in new_node.parent_ids],
            role=new_node.role,
            content=new_node.content,
            children_ids=[str(cid) for cid in new_node.children_ids]
        )

    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

@app.post("/update_message")
def update_message_api(payload: UpdateMessageSchema):
    try:
        from app.crud import update_message
        update_message(payload.tree_id, payload.node_id, payload.new_content)
        return {"success": True}
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))

@app.post("/delete_node")
def delete_node_api(payload: DeleteNodeSchema):
    try:
        delete_node(payload.tree_id, payload.node_id)
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))
    return {"success": True} 