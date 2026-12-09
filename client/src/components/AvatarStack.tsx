import type { User } from '../lib/api';

interface AvatarStackProps {
  members: User[];
  currentUserId: string;
}

export function AvatarStack({ members, currentUserId }: AvatarStackProps) {
  return (
    <div
      className="avatar-stack-wrap"
      aria-label={`${members.length} ${members.length === 1 ? 'pessoa na sala' : 'pessoas na sala'}`}
    >
      <div className="avatar-stack">
        {members.map((member) => {
          const isMe = member.id === currentUserId;
          const label = isMe ? `${member.username} (você)` : member.username;
          return (
            <div
              key={member.id}
              className="avatar-bubble online"
              style={{ backgroundColor: member.color }}
              title={label}
              aria-label={label}
            >
              {member.initial}
            </div>
          );
        })}
      </div>
    </div>
  );
}
