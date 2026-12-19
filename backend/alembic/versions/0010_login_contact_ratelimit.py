"""email as a second login, email confirmation links, and the database-backed rate limiter

Revision ID: 0010
Revises: 0009
Create Date: 2026-12-19 18:00:00

Existing owners log in with their email, which is stored in users.login. It is copied to users.email and counted as
confirmed (an invite or the admin created that address, and reset links were already sent to it), so they can keep
using it and also add a mobile number in Settings.
"""
from datetime import datetime, timezone

from alembic import op
import sqlalchemy as sa


revision = '0010'
down_revision = '0009'
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column('users', sa.Column('email', sa.String(200), nullable=True))
    op.add_column('users', sa.Column('email_verified_at', sa.DateTime(timezone=True), nullable=True))
    op.execute(
        sa.text(
            "UPDATE users SET email = lower(login), email_verified_at = :now "
            "WHERE role = 'owner' AND login LIKE '%@%' AND mobile IS NULL"
        ).bindparams(now=datetime.now(timezone.utc))
    )
    op.create_index('uq_users_email', 'users', ['email'], unique=True)

    op.create_table(
        'email_verifications',
        sa.Column('id', sa.Uuid(), primary_key=True),
        sa.Column('user_id', sa.Uuid(), sa.ForeignKey('users.id'), nullable=False),
        sa.Column('email', sa.String(200), nullable=False),
        sa.Column('token_hash', sa.String(64), nullable=False, unique=True),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False),
        sa.Column('expires_at', sa.DateTime(timezone=True), nullable=False),
        sa.Column('used_at', sa.DateTime(timezone=True), nullable=True),
    )
    op.create_index('ix_email_verifications_user_id', 'email_verifications', ['user_id'])

    op.create_table(
        'rate_hits',
        sa.Column('id', sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column('key', sa.String(200), nullable=False),
        sa.Column('at', sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index('ix_rate_hits_key_at', 'rate_hits', ['key', 'at'])


def downgrade() -> None:
    op.drop_index('ix_rate_hits_key_at', table_name='rate_hits')
    op.drop_table('rate_hits')
    op.drop_index('ix_email_verifications_user_id', table_name='email_verifications')
    op.drop_table('email_verifications')
    op.drop_index('uq_users_email', table_name='users')
    op.drop_column('users', 'email_verified_at')
    op.drop_column('users', 'email')
