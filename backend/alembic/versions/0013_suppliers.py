"""supplier ledger: suppliers, bills, bill items, bill photos, supplier payments

Revision ID: 0013
Revises: 0012
Create Date: 2026-12-23 12:00:00
"""
from alembic import op
import sqlalchemy as sa


revision = '0013'
down_revision = '0012'
branch_labels = None
depends_on = None


def _id():
    return sa.Column('id', sa.Uuid(), primary_key=True)


def _fk(name, target, nullable=False):
    return sa.Column(name, sa.Uuid(), sa.ForeignKey(target), nullable=nullable)


def _money(name):
    return sa.Column(name, sa.Numeric(14, 2), nullable=False)


def _created():
    return sa.Column('created_at', sa.DateTime(timezone=True), nullable=False)


def upgrade() -> None:
    op.create_table(
        'supplier',
        _id(),
        _fk('shop_id', 'shops.id'),
        sa.Column('name', sa.String(length=200), nullable=False),
        sa.Column('phone', sa.String(length=40), nullable=True),
        _created(),
    )
    op.create_index('ix_supplier_shop', 'supplier', ['shop_id'])
    op.create_table(
        'supplier_bill',
        _id(),
        _fk('shop_id', 'shops.id'),
        _fk('supplier_id', 'supplier.id', nullable=True),
        sa.Column('bill_date', sa.Date(), nullable=False),
        _money('transport'),
        _money('labour'),
        sa.Column('crates', sa.Integer(), nullable=False),
        _created(),
        sa.Column('created_by', sa.Uuid(), nullable=False),
    )
    op.create_index('ix_supplier_bill_shop_supplier', 'supplier_bill', ['shop_id', 'supplier_id'])
    op.create_table(
        'supplier_bill_item',
        _id(),
        _fk('shop_id', 'shops.id'),
        _fk('bill_id', 'supplier_bill.id'),
        sa.Column('position', sa.Integer(), nullable=False),
        sa.Column('fruit_name', sa.String(length=120), nullable=False),
        sa.Column('qty', sa.Numeric(10, 2), nullable=False),
        sa.Column('unit', sa.String(length=10), nullable=False),
        _money('rate'),
        _money('amount'),
    )
    op.create_index('ix_supplier_bill_item_bill_id', 'supplier_bill_item', ['bill_id'])
    op.create_table(
        'bill_photo',
        _id(),
        _fk('shop_id', 'shops.id'),
        _fk('bill_id', 'supplier_bill.id'),
        sa.Column('page', sa.Integer(), nullable=False),
        sa.Column('content_type', sa.String(length=20), nullable=False),
        sa.Column('data', sa.LargeBinary(), nullable=False),
        _created(),
        sa.UniqueConstraint('bill_id', 'page', name='uq_bill_photo_page'),
    )
    op.create_index('ix_bill_photo_shop', 'bill_photo', ['shop_id'])
    op.create_table(
        'supplier_payment',
        _id(),
        _fk('shop_id', 'shops.id'),
        _fk('supplier_id', 'supplier.id'),
        _fk('bill_id', 'supplier_bill.id', nullable=True),
        _money('amount'),
        sa.Column('mode', sa.String(length=10), nullable=False),
        sa.Column('paid_on', sa.Date(), nullable=False),
        sa.Column('note', sa.String(length=300), nullable=True),
        sa.Column('slip_type', sa.String(length=20), nullable=True),
        sa.Column('slip_data', sa.LargeBinary(), nullable=True),
        _created(),
        sa.Column('created_by', sa.Uuid(), nullable=False),
    )
    op.create_index('ix_supplier_payment_shop_supplier', 'supplier_payment', ['shop_id', 'supplier_id'])


def downgrade() -> None:
    for table in ('supplier_payment', 'bill_photo', 'supplier_bill_item', 'supplier_bill', 'supplier'):
        op.drop_table(table)  # its indexes go with it
