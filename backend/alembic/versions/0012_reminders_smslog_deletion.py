"""trial reminders, SMS log, owner-requested shop deletion

Revision ID: 0012
Revises: 0011
Create Date: 2026-12-21 12:00:00
"""
from alembic import op
import sqlalchemy as sa


revision = '0012'
down_revision = '0011'
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column('shops', sa.Column('reminder_key', sa.String(length=80), nullable=True))
    op.add_column('shops', sa.Column('deletion_requested_at', sa.DateTime(timezone=True), nullable=True))
    op.create_table(
        'sms_log',
        sa.Column('id', sa.Uuid(), primary_key=True),
        sa.Column('at', sa.DateTime(timezone=True), nullable=False),
        sa.Column('purpose', sa.String(length=20), nullable=False),
        sa.Column('mobile_masked', sa.String(length=30), nullable=False),
        sa.Column('provider', sa.String(length=20), nullable=False),
        sa.Column('ok', sa.Boolean(), nullable=False),
        sa.Column('error', sa.String(length=200), nullable=True),
    )
    op.create_index('ix_sms_log_at', 'sms_log', ['at'])


def downgrade() -> None:
    op.drop_index('ix_sms_log_at', table_name='sms_log')
    op.drop_table('sms_log')
    op.drop_column('shops', 'deletion_requested_at')
    op.drop_column('shops', 'reminder_key')
