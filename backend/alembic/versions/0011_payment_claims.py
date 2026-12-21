"""payment claims: an owner says "I paid", the admin confirms

Revision ID: 0011
Revises: 0010
Create Date: 2026-12-20 21:00:00
"""
from alembic import op
import sqlalchemy as sa


revision = '0011'
down_revision = '0010'
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        'payment_claims',
        sa.Column('id', sa.Uuid(), primary_key=True),
        sa.Column('shop_id', sa.Uuid(), sa.ForeignKey('shops.id'), nullable=False),
        sa.Column('user_id', sa.Uuid(), nullable=True),
        sa.Column('plan', sa.String(10), nullable=False),
        sa.Column('amount', sa.Numeric(14, 2), nullable=False),
        sa.Column('mode', sa.String(10), nullable=False),
        sa.Column('reference', sa.String(80), nullable=False),
        sa.Column('note', sa.String(300), nullable=True),
        sa.Column('status', sa.String(10), nullable=False, server_default='pending'),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False),
        sa.Column('decided_at', sa.DateTime(timezone=True), nullable=True),
        sa.Column('decision_note', sa.String(300), nullable=True),
        sa.Column('payment_id', sa.Uuid(), nullable=True),
    )
    op.create_index('ix_payment_claims_shop_id', 'payment_claims', ['shop_id'])


def downgrade() -> None:
    op.drop_index('ix_payment_claims_shop_id', table_name='payment_claims')
    op.drop_table('payment_claims')
