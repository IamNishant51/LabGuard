"""Create the first administrator from the terminal (used by start-lan.bat).

Does nothing when an account already exists, so it is safe to run on every
start. Same validation and one-time rule as ``POST /api/v1/auth/bootstrap``.
"""

import getpass
import sys

from pydantic import ValidationError
from sqlalchemy import func, select

from labguard_api.database import get_session_factory
from labguard_api.models import Role, User
from labguard_api.schemas import BootstrapIn
from labguard_api.security import hash_password


def main() -> int:
    with get_session_factory()() as db:
        if db.scalar(select(func.count()).select_from(User)):
            return 0
        print("\nFirst start: create the administrator account for this server.")
        while True:
            try:
                email = input("  Email: ")
                name = input("  Your name: ")
                password = getpass.getpass("  Password (12+ characters, hidden while typing): ")
                if getpass.getpass("  Repeat password: ") != password:
                    print("  Passwords do not match. Try again.\n")
                    continue
                data = BootstrapIn(email=email, password=password, display_name=name)
            except ValidationError as exc:
                # Name the field and rule only; never echo the typed password.
                for error in exc.errors():
                    print(f"  {error['loc'][0]}: {error['msg']}")
                print()
                continue
            except (EOFError, KeyboardInterrupt):
                print("\nNo administrator created.", file=sys.stderr)
                return 1
            db.add(
                User(
                    email=data.email,
                    display_name=data.display_name,
                    password_hash=hash_password(data.password),
                    role=Role.ADMIN,
                )
            )
            db.commit()
            print(f"  Administrator {data.email} created.\n")
            return 0


if __name__ == "__main__":
    raise SystemExit(main())
