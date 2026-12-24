from app.models.models import Category


def create_category(db, org_id: int, name: str):
    """
    Create a new category in the database.

    Args:
        db: Database session.
        org_id: ID of the organization.
        name: Name of the category.
        description: Description of the category (optional).

    Returns:
        The created Category object.
    """
    category = Category(org_id=org_id, name=name)
    db.add(category)
    return category


def get_categories_by_org_id(db, org_id: int):
    """
    Retrieve all categories for an organization.

    Args:
        db: Database session.
        org_id: ID of the organization.

    Returns:
        List of Category objects for the organization.
    """
    return db.query(Category).filter(Category.org_id == org_id).all()


def get_or_create_categories(db, org_id: int):
    """The categories of an organization, with one to start with if it has none."""
    categories = get_categories_by_org_id(db, org_id)
    if not categories:
        categories = [create_category(db, org_id=org_id, name="Main")]
        db.flush()
    return categories
