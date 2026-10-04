from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import Node


def resolve_node(db: Session, ref: int | str) -> Node:
    """Look a node up by id or by name."""
    if isinstance(ref, int) or (isinstance(ref, str) and ref.isdigit()):
        node = db.get(Node, int(ref))
    else:
        node = db.scalar(select(Node).where(Node.name == ref))
    if node is None:
        raise HTTPException(status_code=404, detail=f"Node '{ref}' not found")
    return node
