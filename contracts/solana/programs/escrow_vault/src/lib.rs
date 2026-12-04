use anchor_lang::prelude::*;
use anchor_spl::associated_token::AssociatedToken;
use anchor_spl::token_interface::{
    close_account, transfer_checked, CloseAccount, Mint, TokenAccount, TokenInterface,
    TransferChecked,
};

declare_id!("Escrow1111111111111111111111111111111111111");

pub const BPS_DENOMINATOR: u128 = 10_000;
pub const MAX_PLATFORM_FEE_BPS: u16 = 5_000;

#[program]
pub mod escrow_vault {
    use super::*;

    /// Locks SPL / Token-2022 tokens into a deterministic per-order PDA vault.
    pub fn deposit(
        ctx: Context<Deposit>,
        order_id: [u8; 32],
        amount: u64,
        platform_fee_bps: u16,
        confirm_deadline: i64,
    ) -> Result<()> {
        require!(amount > 0, EscrowError::InvalidAmount);
        require!(
            platform_fee_bps <= MAX_PLATFORM_FEE_BPS,
            EscrowError::InvalidFeeBps
        );
        let now = Clock::get()?.unix_timestamp;
        require!(confirm_deadline > now, EscrowError::InvalidDeadline);

        let escrow = &mut ctx.accounts.escrow_state;
        escrow.order_id = order_id;
        escrow.buyer_refund = ctx.accounts.buyer.key();
        escrow.merchant_wallet = ctx.accounts.merchant_wallet.key();
        escrow.platform_treasury = ctx.accounts.platform_treasury.key();
        escrow.arbiter = ctx.accounts.arbiter.key();
        escrow.mint = ctx.accounts.mint.key();
        escrow.amount = amount;
        escrow.platform_fee_bps = platform_fee_bps;
        escrow.confirm_deadline = confirm_deadline;
        escrow.status = EscrowStatus::Funded;
        escrow.bump = ctx.bumps.escrow_state;

        transfer_checked(
            CpiContext::new(
                ctx.accounts.token_program.to_account_info(),
                TransferChecked {
                    from: ctx.accounts.buyer_token_account.to_account_info(),
                    mint: ctx.accounts.mint.to_account_info(),
                    to: ctx.accounts.vault_token_account.to_account_info(),
                    authority: ctx.accounts.buyer.to_account_info(),
                },
            ),
            amount,
            ctx.accounts.mint.decimals,
        )?;

        emit!(OrderFunded {
            order_id,
            mint: escrow.mint,
            buyer_refund: escrow.buyer_refund,
            merchant_wallet: escrow.merchant_wallet,
            amount,
            platform_fee_bps,
            confirm_deadline,
        });

        Ok(())
    }

    /// Atomically splits locked vault balance between platform treasury and merchant, then reclaims rent.
    pub fn confirm_and_settle(ctx: Context<SettleEscrow>) -> Result<()> {
        let escrow = &mut ctx.accounts.escrow_state;
        require!(
            escrow.status == EscrowStatus::Funded,
            EscrowError::InvalidState
        );

        let signer_key = ctx.accounts.authority.key();
        require!(
            signer_key == escrow.buyer_refund || signer_key == escrow.arbiter,
            EscrowError::Unauthorized
        );

        escrow.status = EscrowStatus::Settled;

        let total = escrow.amount as u128;
        let fee_amount = ((total * escrow.platform_fee_bps as u128) / BPS_DENOMINATOR) as u64;
        let merchant_amount = escrow.amount.checked_sub(fee_amount).unwrap();

        let order_id = escrow.order_id;
        let bump = escrow.bump;
        let seeds: &[&[u8]] = &[b"escrow", order_id.as_ref(), &[bump]];
        let signer_seeds = &[seeds];

        if fee_amount > 0 {
            transfer_checked(
                CpiContext::new_with_signer(
                    ctx.accounts.token_program.to_account_info(),
                    TransferChecked {
                        from: ctx.accounts.vault_token_account.to_account_info(),
                        mint: ctx.accounts.mint.to_account_info(),
                        to: ctx.accounts.treasury_token_account.to_account_info(),
                        authority: ctx.accounts.escrow_state.to_account_info(),
                    },
                    signer_seeds,
                ),
                fee_amount,
                ctx.accounts.mint.decimals,
            )?;
        }

        if merchant_amount > 0 {
            transfer_checked(
                CpiContext::new_with_signer(
                    ctx.accounts.token_program.to_account_info(),
                    TransferChecked {
                        from: ctx.accounts.vault_token_account.to_account_info(),
                        mint: ctx.accounts.mint.to_account_info(),
                        to: ctx.accounts.merchant_token_account.to_account_info(),
                        authority: ctx.accounts.escrow_state.to_account_info(),
                    },
                    signer_seeds,
                ),
                merchant_amount,
                ctx.accounts.mint.decimals,
            )?;
        }

        close_account(CpiContext::new_with_signer(
            ctx.accounts.token_program.to_account_info(),
            CloseAccount {
                account: ctx.accounts.vault_token_account.to_account_info(),
                destination: ctx.accounts.rent_recipient.to_account_info(),
                authority: ctx.accounts.escrow_state.to_account_info(),
            },
            signer_seeds,
        ))?;

        emit!(OrderSettled {
            order_id,
            platform_fee_amount: fee_amount,
            merchant_net_amount: merchant_amount,
        });

        Ok(())
    }

    /// Refunds 100% of locked tokens to buyer_refund after confirm_deadline or by merchant cancellation.
    pub fn refund(ctx: Context<RefundEscrow>) -> Result<()> {
        let escrow = &mut ctx.accounts.escrow_state;
        require!(
            escrow.status == EscrowStatus::Funded,
            EscrowError::InvalidState
        );

        let now = Clock::get()?.unix_timestamp;
        let caller = ctx.accounts.caller.key();
        let is_merchant = caller == escrow.merchant_wallet;
        require!(
            is_merchant || now > escrow.confirm_deadline,
            EscrowError::DeadlineNotReached
        );

        escrow.status = EscrowStatus::Refunded;

        let order_id = escrow.order_id;
        let bump = escrow.bump;
        let seeds: &[&[u8]] = &[b"escrow", order_id.as_ref(), &[bump]];
        let signer_seeds = &[seeds];

        transfer_checked(
            CpiContext::new_with_signer(
                ctx.accounts.token_program.to_account_info(),
                TransferChecked {
                    from: ctx.accounts.vault_token_account.to_account_info(),
                    mint: ctx.accounts.mint.to_account_info(),
                    to: ctx.accounts.buyer_refund_token_account.to_account_info(),
                    authority: ctx.accounts.escrow_state.to_account_info(),
                },
                signer_seeds,
            ),
            escrow.amount,
            ctx.accounts.mint.decimals,
        )?;

        close_account(CpiContext::new_with_signer(
            ctx.accounts.token_program.to_account_info(),
            CloseAccount {
                account: ctx.accounts.vault_token_account.to_account_info(),
                destination: ctx.accounts.rent_recipient.to_account_info(),
                authority: ctx.accounts.escrow_state.to_account_info(),
            },
            signer_seeds,
        ))?;

        emit!(OrderRefunded {
            order_id,
            recipient: escrow.buyer_refund,
            amount: escrow.amount,
        });

        Ok(())
    }

    /// Freezes a funded escrow for Squads multi-sig arbitration.
    pub fn raise_dispute(ctx: Context<RaiseDispute>) -> Result<()> {
        let escrow = &mut ctx.accounts.escrow_state;
        require!(
            escrow.status == EscrowStatus::Funded,
            EscrowError::InvalidState
        );
        let caller = ctx.accounts.caller.key();
        require!(
            caller == escrow.buyer_refund
                || caller == escrow.merchant_wallet
                || caller == escrow.arbiter,
            EscrowError::Unauthorized
        );

        escrow.status = EscrowStatus::Disputed;
        emit!(OrderDisputed {
            order_id: escrow.order_id,
            raised_by: caller,
        });
        Ok(())
    }

    /// Multi-sig arbiter resolves a disputed order with an explicit bps split summing to 10000.
    pub fn resolve_dispute(
        ctx: Context<ResolveDispute>,
        buyer_bps: u16,
        merchant_bps: u16,
        fee_bps: u16,
    ) -> Result<()> {
        let escrow = &mut ctx.accounts.escrow_state;
        require!(
            escrow.status == EscrowStatus::Disputed,
            EscrowError::InvalidState
        );
        require_keys_eq!(
            ctx.accounts.arbiter.key(),
            escrow.arbiter,
            EscrowError::Unauthorized
        );
        require!(
            (buyer_bps as u32) + (merchant_bps as u32) + (fee_bps as u32) == 10_000,
            EscrowError::InvalidDisputeSplit
        );

        escrow.status = EscrowStatus::Resolved;

        let total = escrow.amount as u128;
        let buyer_amount = ((total * buyer_bps as u128) / BPS_DENOMINATOR) as u64;
        let fee_amount = ((total * fee_bps as u128) / BPS_DENOMINATOR) as u64;
        let merchant_amount = escrow
            .amount
            .checked_sub(buyer_amount)
            .unwrap()
            .checked_sub(fee_amount)
            .unwrap();

        let order_id = escrow.order_id;
        let bump = escrow.bump;
        let seeds: &[&[u8]] = &[b"escrow", order_id.as_ref(), &[bump]];
        let signer_seeds = &[seeds];

        if buyer_amount > 0 {
            transfer_checked(
                CpiContext::new_with_signer(
                    ctx.accounts.token_program.to_account_info(),
                    TransferChecked {
                        from: ctx.accounts.vault_token_account.to_account_info(),
                        mint: ctx.accounts.mint.to_account_info(),
                        to: ctx.accounts.buyer_refund_token_account.to_account_info(),
                        authority: ctx.accounts.escrow_state.to_account_info(),
                    },
                    signer_seeds,
                ),
                buyer_amount,
                ctx.accounts.mint.decimals,
            )?;
        }

        if fee_amount > 0 {
            transfer_checked(
                CpiContext::new_with_signer(
                    ctx.accounts.token_program.to_account_info(),
                    TransferChecked {
                        from: ctx.accounts.vault_token_account.to_account_info(),
                        mint: ctx.accounts.mint.to_account_info(),
                        to: ctx.accounts.treasury_token_account.to_account_info(),
                        authority: ctx.accounts.escrow_state.to_account_info(),
                    },
                    signer_seeds,
                ),
                fee_amount,
                ctx.accounts.mint.decimals,
            )?;
        }

        if merchant_amount > 0 {
            transfer_checked(
                CpiContext::new_with_signer(
                    ctx.accounts.token_program.to_account_info(),
                    TransferChecked {
                        from: ctx.accounts.vault_token_account.to_account_info(),
                        mint: ctx.accounts.mint.to_account_info(),
                        to: ctx.accounts.merchant_token_account.to_account_info(),
                        authority: ctx.accounts.escrow_state.to_account_info(),
                    },
                    signer_seeds,
                ),
                merchant_amount,
                ctx.accounts.mint.decimals,
            )?;
        }

        close_account(CpiContext::new_with_signer(
            ctx.accounts.token_program.to_account_info(),
            CloseAccount {
                account: ctx.accounts.vault_token_account.to_account_info(),
                destination: ctx.accounts.rent_recipient.to_account_info(),
                authority: ctx.accounts.escrow_state.to_account_info(),
            },
            signer_seeds,
        ))?;

        emit!(OrderResolved {
            order_id,
            buyer_amount,
            merchant_amount,
            platform_fee_amount: fee_amount,
        });

        Ok(())
    }
}

#[derive(Accounts)]
#[instruction(order_id: [u8; 32])]
pub struct Deposit<'info> {
    #[account(mut)]
    pub buyer: Signer<'info>,
    /// CHECK: Verified merchant payout wallet stored immutably on the PDA.
    pub merchant_wallet: UncheckedAccount<'info>,
    /// CHECK: Verified platform treasury wallet stored immutably on the PDA.
    pub platform_treasury: UncheckedAccount<'info>,
    /// CHECK: Squads multi-sig arbiter pubkey stored immutably on the PDA.
    pub arbiter: UncheckedAccount<'info>,
    pub mint: InterfaceAccount<'info, Mint>,
    #[account(
        mut,
        associated_token::mint = mint,
        associated_token::authority = buyer,
        associated_token::token_program = token_program
    )]
    pub buyer_token_account: InterfaceAccount<'info, TokenAccount>,
    #[account(
        init,
        payer = buyer,
        space = 8 + EscrowState::INIT_SPACE,
        seeds = [b"escrow", order_id.as_ref()],
        bump
    )]
    pub escrow_state: Account<'info, EscrowState>,
    #[account(
        init,
        payer = buyer,
        associated_token::mint = mint,
        associated_token::authority = escrow_state,
        associated_token::token_program = token_program
    )]
    pub vault_token_account: InterfaceAccount<'info, TokenAccount>,
    pub token_program: Interface<'info, TokenInterface>,
    pub associated_token_program: Program<'info, AssociatedToken>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct SettleEscrow<'info> {
    pub authority: Signer<'info>,
    #[account(mut)]
    pub rent_recipient: SystemAccount<'info>,
    #[account(
        mut,
        seeds = [b"escrow", escrow_state.order_id.as_ref()],
        bump = escrow_state.bump,
        has_one = mint
    )]
    pub escrow_state: Account<'info, EscrowState>,
    pub mint: InterfaceAccount<'info, Mint>,
    #[account(
        mut,
        associated_token::mint = mint,
        associated_token::authority = escrow_state,
        associated_token::token_program = token_program
    )]
    pub vault_token_account: InterfaceAccount<'info, TokenAccount>,
    #[account(
        mut,
        token::mint = mint,
        token::authority = escrow_state.platform_treasury,
        token::token_program = token_program
    )]
    pub treasury_token_account: InterfaceAccount<'info, TokenAccount>,
    #[account(
        mut,
        token::mint = mint,
        token::authority = escrow_state.merchant_wallet,
        token::token_program = token_program
    )]
    pub merchant_token_account: InterfaceAccount<'info, TokenAccount>,
    pub token_program: Interface<'info, TokenInterface>,
}

#[derive(Accounts)]
pub struct RefundEscrow<'info> {
    pub caller: Signer<'info>,
    #[account(mut)]
    pub rent_recipient: SystemAccount<'info>,
    #[account(
        mut,
        seeds = [b"escrow", escrow_state.order_id.as_ref()],
        bump = escrow_state.bump,
        has_one = mint
    )]
    pub escrow_state: Account<'info, EscrowState>,
    pub mint: InterfaceAccount<'info, Mint>,
    #[account(
        mut,
        associated_token::mint = mint,
        associated_token::authority = escrow_state,
        associated_token::token_program = token_program
    )]
    pub vault_token_account: InterfaceAccount<'info, TokenAccount>,
    #[account(
        mut,
        token::mint = mint,
        token::authority = escrow_state.buyer_refund,
        token::token_program = token_program
    )]
    pub buyer_refund_token_account: InterfaceAccount<'info, TokenAccount>,
    pub token_program: Interface<'info, TokenInterface>,
}

#[derive(Accounts)]
pub struct RaiseDispute<'info> {
    pub caller: Signer<'info>,
    #[account(
        mut,
        seeds = [b"escrow", escrow_state.order_id.as_ref()],
        bump = escrow_state.bump
    )]
    pub escrow_state: Account<'info, EscrowState>,
}

#[derive(Accounts)]
pub struct ResolveDispute<'info> {
    pub arbiter: Signer<'info>,
    #[account(mut)]
    pub rent_recipient: SystemAccount<'info>,
    #[account(
        mut,
        seeds = [b"escrow", escrow_state.order_id.as_ref()],
        bump = escrow_state.bump,
        has_one = mint
    )]
    pub escrow_state: Account<'info, EscrowState>,
    pub mint: InterfaceAccount<'info, Mint>,
    #[account(
        mut,
        associated_token::mint = mint,
        associated_token::authority = escrow_state,
        associated_token::token_program = token_program
    )]
    pub vault_token_account: InterfaceAccount<'info, TokenAccount>,
    #[account(
        mut,
        token::mint = mint,
        token::authority = escrow_state.buyer_refund,
        token::token_program = token_program
    )]
    pub buyer_refund_token_account: InterfaceAccount<'info, TokenAccount>,
    #[account(
        mut,
        token::mint = mint,
        token::authority = escrow_state.platform_treasury,
        token::token_program = token_program
    )]
    pub treasury_token_account: InterfaceAccount<'info, TokenAccount>,
    #[account(
        mut,
        token::mint = mint,
        token::authority = escrow_state.merchant_wallet,
        token::token_program = token_program
    )]
    pub merchant_token_account: InterfaceAccount<'info, TokenAccount>,
    pub token_program: Interface<'info, TokenInterface>,
}

#[account]
#[derive(InitSpace)]
pub struct EscrowState {
    pub order_id: [u8; 32],
    pub buyer_refund: Pubkey,
    pub merchant_wallet: Pubkey,
    pub platform_treasury: Pubkey,
    pub arbiter: Pubkey,
    pub mint: Pubkey,
    pub amount: u64,
    pub platform_fee_bps: u16,
    pub confirm_deadline: i64,
    pub status: EscrowStatus,
    pub bump: u8,
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, PartialEq, Eq, InitSpace)]
pub enum EscrowStatus {
    Funded,
    Settled,
    Refunded,
    Disputed,
    Resolved,
}

#[event]
pub struct OrderFunded {
    pub order_id: [u8; 32],
    pub mint: Pubkey,
    pub buyer_refund: Pubkey,
    pub merchant_wallet: Pubkey,
    pub amount: u64,
    pub platform_fee_bps: u16,
    pub confirm_deadline: i64,
}

#[event]
pub struct OrderSettled {
    pub order_id: [u8; 32],
    pub platform_fee_amount: u64,
    pub merchant_net_amount: u64,
}

#[event]
pub struct OrderRefunded {
    pub order_id: [u8; 32],
    pub recipient: Pubkey,
    pub amount: u64,
}

#[event]
pub struct OrderDisputed {
    pub order_id: [u8; 32],
    pub raised_by: Pubkey,
}

#[event]
pub struct OrderResolved {
    pub order_id: [u8; 32],
    pub buyer_amount: u64,
    pub merchant_amount: u64,
    pub platform_fee_amount: u64,
}

#[error_code]
pub enum EscrowError {
    #[msg("Amount must be greater than zero")]
    InvalidAmount,
    #[msg("Platform fee bps exceeds maximum allowed")]
    InvalidFeeBps,
    #[msg("Confirm deadline must be in the future")]
    InvalidDeadline,
    #[msg("Invalid escrow state for this instruction")]
    InvalidState,
    #[msg("Signer is not authorized")]
    Unauthorized,
    #[msg("Confirm deadline has not yet elapsed")]
    DeadlineNotReached,
    #[msg("Dispute split bps must sum to 10000")]
    InvalidDisputeSplit,
}
