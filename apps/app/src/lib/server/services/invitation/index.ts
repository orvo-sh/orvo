import type { DB } from "@repo/db";
import { createCanSignUp } from "./methods/can-sign-up";
import { createGetInvitation } from "./methods/get-invitation";

class InvitationService {
  private canSignUpMethod: ReturnType<typeof createCanSignUp>;
  private getInvitationMethod: ReturnType<typeof createGetInvitation>;

  constructor(db: DB, config: { inviteOnly: boolean }) {
    this.canSignUpMethod = createCanSignUp({ db, config });
    this.getInvitationMethod = createGetInvitation(db);
  }

  async canSignUp(input: Parameters<typeof this.canSignUpMethod>[0]) {
    return this.canSignUpMethod(input);
  }

  async getInvitation(id: string) {
    return this.getInvitationMethod(id);
  }
}

export { InvitationService };
