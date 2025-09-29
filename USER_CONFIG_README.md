# User Configuration System

This application now uses a configuration-based system for managing users and their admin privileges.

## Configuration Files

### Server Configuration
- **Location**: `server/config/users.json`
- **Purpose**: Defines users for the server-side authentication and database initialization

### Client Configuration  
- **Location**: `config/users.json`
- **Purpose**: Defines users for the client-side UI and friend lists

## Configuration Format

Both configuration files use the same JSON format:

```json
{
  "users": [
    {
      "id": "0",
      "username": "yash",
      "password": "adminpass",
      "isAdmin": true
    },
    {
      "id": "1", 
      "username": "alice",
      "password": "pass1",
      "isAdmin": false
    }
  ]
}
```

### Field Descriptions

- **id**: Unique identifier for the user (string)
- **username**: Login username (string)
- **password**: Login password (string) 
- **isAdmin**: Boolean flag indicating admin privileges (true/false)

## Admin vs Regular Users

### Admin Users (`isAdmin: true`)
- Can see all regular users in their friends list
- Have access to admin-specific features
- Displayed with an "ADMIN" badge in the UI
- Role shown as "Admin" in the status section

### Regular Users (`isAdmin: false`)
- Can only see admin users in their friends list
- Standard user functionality
- Role shown as "User" in the status section

## Adding New Users

1. **Edit the configuration files**:
   - Update `server/config/users.json` for server-side
   - Update `config/users.json` for client-side
   - Use unique IDs and usernames
   - Set `isAdmin` to `true` for admin users, `false` for regular users

2. **Restart the server** to load new users into the database

3. **Restart the client** to load new users into the UI

## Example: Adding a New Admin User

```json
{
  "users": [
    {
      "id": "0",
      "username": "yash", 
      "password": "adminpass",
      "isAdmin": true
    },
    {
      "id": "6",
      "username": "newadmin",
      "password": "adminpass123",
      "isAdmin": true
    }
  ]
}
```

## Example: Adding a New Regular User

```json
{
  "users": [
    {
      "id": "0",
      "username": "yash",
      "password": "adminpass", 
      "isAdmin": true
    },
    {
      "id": "7",
      "username": "newuser",
      "password": "userpass123",
      "isAdmin": false
    }
  ]
}
```

## Database Integration

The server automatically:
- Creates the `isAdmin` column in the users table
- Loads users from the configuration file on startup
- Updates existing users with admin status from config
- Maintains backward compatibility with existing databases

## Security Notes

- Passwords are stored in plain text in the config files (for development)
- In production, implement proper password hashing
- Keep configuration files secure and don't commit them to version control
- Consider using environment variables for sensitive data

## Troubleshooting

### Users not appearing after config change
- Ensure both server and client config files are updated
- Restart both server and client applications
- Check that user IDs are unique
- Verify JSON syntax is valid

### Admin privileges not working
- Check that `isAdmin` is set to `true` in both config files
- Verify the user is properly loaded in the database
- Check server logs for any configuration loading errors

### Database errors
- The system automatically adds the `isAdmin` column to existing databases
- If you encounter issues, you may need to manually add the column:
  ```sql
  ALTER TABLE users ADD COLUMN isAdmin BOOLEAN DEFAULT FALSE;
  ```
