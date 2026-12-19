"""mobile number on users and the sign-up codes

Revision ID: 0009
Revises: 0008
Create Date: 2026-12-19 10:00:00
"""
from alembic import op
import sqlalchemy as sa


revision = '0009'
down_revision = '0008'
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column('users', sa.Column('mobile', sa.String(20), nullable=True))
    op.add_column('shops', sa.Column('trade', sa.String(20), nullable=True))
    op.create_index('uq_users_mobile', 'users', ['mobile'], unique=True)
    op.create_table(
        'otp_codes',
        sa.Column('id', sa.Uuid(), primary_key=True),
        sa.Column('mobile', sa.String(20), nullable=False),
        sa.Column('purpose', sa.String(10), nullable=False, server_default='signup'),
        sa.Column('code_hash', sa.String(64), nullable=False),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False),
        sa.Column('expires_at', sa.DateTime(timezone=True), nullable=False),
        sa.Column('attempts', sa.Integer(), nullable=False, server_default='0'),
        sa.Column('verified_at', sa.DateTime(timezone=True), nullable=True),
        sa.Column('token_hash', sa.String(64), nullable=True, unique=True),
        sa.Column('consumed_at', sa.DateTime(timezone=True), nullable=True),
    )
    op.create_index('ix_otp_codes_mobile', 'otp_codes', ['mobile'])


def downgrade() -> None:
    op.drop_index('ix_otp_codes_mobile', table_name='otp_codes')
    op.drop_table('otp_codes')
    op.drop_column('shops', 'trade')
    op.drop_index('uq_users_mobile', table_name='users')
    op.drop_column('users', 'mobile')
