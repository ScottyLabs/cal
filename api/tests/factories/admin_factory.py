import pytest

from app.models.models import Admin


@pytest.fixture
def admin_factory(db):
    def create_admin_factory(*, user, org, role="admin", category_id=None):
        admin = Admin(
            org_id=org.id, user_id=user.id, role=role, category_id=category_id
        )
        db.add(admin)
        return admin

    return create_admin_factory
